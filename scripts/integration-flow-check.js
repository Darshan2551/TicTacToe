const net = require('net');
const { spawn } = require('child_process');
const { io } = require('socket.io-client');

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function findOpenPort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = address && typeof address === 'object' ? address.port : null;
      server.close((closeErr) => {
        if (closeErr) {
          reject(closeErr);
          return;
        }
        if (!port) {
          reject(new Error('Could not determine an open port.'));
          return;
        }
        resolve(port);
      });
    });
  });
}

async function waitForHealth(baseUrl, timeoutMs = 15000) {
  const start = Date.now();
  let lastError = null;

  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) {
        return;
      }
      lastError = new Error(`Health endpoint returned ${response.status}`);
    } catch (err) {
      lastError = err;
    }
    await sleep(250);
  }

  throw new Error(`Server did not become healthy in time. Last error: ${lastError?.message || 'unknown'}`);
}

function connectClient(baseUrl, label) {
  return new Promise((resolve, reject) => {
    const socket = io(baseUrl, {
      transports: ['websocket', 'polling'],
      reconnection: false,
      timeout: 6000,
    });

    const onConnect = () => {
      cleanup();
      resolve(socket);
    };

    const onError = (err) => {
      cleanup();
      reject(new Error(`${label} failed to connect: ${err?.message || err || 'unknown error'}`));
    };

    function cleanup() {
      socket.off('connect', onConnect);
      socket.off('connect_error', onError);
    }

    socket.on('connect', onConnect);
    socket.on('connect_error', onError);
  });
}

function emitWithAck(socket, eventName, payload, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`${eventName} timed out`));
    }, timeoutMs);

    socket.emit(eventName, payload, (response) => {
      clearTimeout(timeout);
      if (!response) {
        reject(new Error(`${eventName} returned empty response`));
        return;
      }
      if (response.ok === false) {
        reject(new Error(`${eventName} failed: ${response.error || 'unknown error'}`));
        return;
      }
      resolve(response);
    });
  });
}

async function main() {
  const port = await findOpenPort();
  const baseUrl = `http://127.0.0.1:${port}`;

  const server = spawn(process.execPath, ['server/server.js'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let logs = '';
  server.stdout.on('data', (chunk) => {
    logs += chunk.toString();
  });
  server.stderr.on('data', (chunk) => {
    logs += chunk.toString();
  });

  let host = null;
  let guest = null;
  let hostReconnect = null;

  try {
    await waitForHealth(baseUrl);

    host = await connectClient(baseUrl, 'Host');
    const create = await emitWithAck(host, 'createGame', {
      username: 'HostA',
      avatar: 'H',
      gridSize: 3,
    });

    assert(typeof create.roomCode === 'string' && /^[A-Z0-9]{6}$/.test(create.roomCode), 'Invalid room code from createGame');
    assert(create.role === 'player', 'Host should be a player');
    assert(create.symbol === 'X', 'Host should be symbol X');
    assert(typeof create.token === 'string' && create.token.length > 8, 'Host token missing');

    const roomCode = create.roomCode;
    const hostToken = create.token;

    guest = await connectClient(baseUrl, 'Guest');
    const join = await emitWithAck(guest, 'joinGame', {
      roomCode,
      username: 'GuestB',
      avatar: 'G',
    });

    assert(join.role === 'player', 'Guest should join as player');
    assert(join.symbol === 'O', 'Guest should be symbol O');
    assert(typeof join.token === 'string' && join.token.length > 8, 'Guest token missing');
    assert(join.state?.status === 'playing', 'Game should be in playing state after second player joins');

    host.disconnect();
    await sleep(250);

    hostReconnect = await connectClient(baseUrl, 'HostReconnect');
    const reconnect = await emitWithAck(hostReconnect, 'reconnectGame', {
      roomCode,
      token: hostToken,
      username: 'HostA',
      avatar: 'H',
    });

    assert(reconnect.role === 'player', 'Reconnected host should be a player');
    assert(reconnect.symbol === 'X', 'Reconnected host should be symbol X');
    assert(reconnect.state?.players?.X?.connected === true, 'Host should be marked connected after reconnect');

    const move = await emitWithAck(hostReconnect, 'makeMove', {
      roomCode,
      token: hostToken,
      index: 0,
    });
    assert(move.state?.board?.[0] === 'X', 'Move result did not update board as expected');

    const roomResponse = await fetch(`${baseUrl}/api/rooms/${encodeURIComponent(roomCode)}`);
    const roomPayload = await roomResponse.json();
    assert(roomResponse.ok && roomPayload.ok, 'Room API should return room details');
    assert(roomPayload.room.status === 'playing' || roomPayload.room.status === 'finished', 'Unexpected room status from API');

    console.log('PASS integration flow: create -> join -> reconnect -> move');
  } catch (err) {
    console.error(`FAIL integration flow: ${err.message}`);
    if (logs.trim()) {
      console.error('Server logs:');
      console.error(logs.trim());
    }
    process.exitCode = 1;
  } finally {
    [host, guest, hostReconnect].forEach((socket) => {
      if (socket && socket.connected) {
        socket.disconnect();
      }
    });

    if (server && !server.killed) {
      server.kill('SIGTERM');
      await sleep(200);
      if (!server.killed) {
        server.kill('SIGKILL');
      }
    }
  }
}

main().catch((err) => {
  console.error(`FAIL integration flow: ${err.message}`);
  process.exit(1);
});
