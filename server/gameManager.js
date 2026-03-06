const crypto = require('crypto');

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const VALID_GRID_SIZES = new Set([3, 5, 7]);
const WIN_LENGTH_BY_SIZE = {
  3: 3,
  5: 4,
  7: 5,
};
const DEFAULT_AVATAR = '\u{1F60E}';

function generateToken() {
  return crypto.randomUUID().replace(/-/g, '');
}

function sanitizeUsername(name) {
  const trimmed = String(name || '').trim();
  const collapsed = trimmed.replace(/\s+/g, ' ');
  const cleaned = collapsed.replace(/[^A-Za-z0-9 _-]/g, '');
  return cleaned.slice(0, 16) || `Player${Math.floor(Math.random() * 900 + 100)}`;
}

function sanitizeAvatar(avatar) {
  const fallback = DEFAULT_AVATAR;
  const text = String(avatar || '').trim();
  if (!text) {
    return fallback;
  }
  return Array.from(text)[0] || fallback;
}

function normalizeGridSize(size) {
  const parsed = Number(size);
  if (!VALID_GRID_SIZES.has(parsed)) {
    return 3;
  }
  return parsed;
}

function createEmptyBoard(size) {
  return new Array(size * size).fill(null);
}

function getWinLength(size) {
  return WIN_LENGTH_BY_SIZE[size] || size;
}

function isBoardFull(board) {
  for (let i = 0; i < board.length; i += 1) {
    if (!board[i]) {
      return false;
    }
  }
  return true;
}

function getRun(board, size, row, col, dRow, dCol, symbol) {
  const inBounds = (r, c) => r >= 0 && r < size && c >= 0 && c < size;
  const indices = [];

  let r = row;
  let c = col;
  while (inBounds(r - dRow, c - dCol) && board[(r - dRow) * size + (c - dCol)] === symbol) {
    r -= dRow;
    c -= dCol;
  }

  while (inBounds(r, c) && board[r * size + c] === symbol) {
    indices.push(r * size + c);
    r += dRow;
    c += dCol;
  }

  return indices;
}

function checkWinnerFromMove(board, size, winLength, moveIndex, symbol) {
  const row = Math.floor(moveIndex / size);
  const col = moveIndex % size;
  const directions = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ];

  for (let i = 0; i < directions.length; i += 1) {
    const [dRow, dCol] = directions[i];
    const run = getRun(board, size, row, col, dRow, dCol, symbol);
    if (run.length >= winLength) {
      const movePos = run.indexOf(moveIndex);
      const start = Math.max(0, Math.min(movePos, run.length - winLength));
      return {
        winner: symbol,
        winLine: run.slice(start, start + winLength),
      };
    }
  }

  return null;
}

function createPlayer(profile, symbol, socketId) {
  return {
    symbol,
    username: sanitizeUsername(profile?.username),
    avatar: sanitizeAvatar(profile?.avatar),
    token: generateToken(),
    socketId,
    connected: true,
    disconnectedAt: null,
    joinedAt: Date.now(),
  };
}

class GameManager {
  constructor({
    moveTimerSeconds = 20,
    disconnectGraceMs = 60000,
    roomIdleMs = 30 * 60 * 1000,
  } = {}) {
    this.rooms = new Map();
    this.moveTimerSeconds = moveTimerSeconds;
    this.disconnectGraceMs = disconnectGraceMs;
    this.roomIdleMs = roomIdleMs;
  }

  generateRoomCode() {
    const pick = () => ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
    for (let i = 0; i < 1500; i += 1) {
      const code = `${pick()}${pick()}${pick()}${pick()}${pick()}${pick()}`;
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    throw new Error('Failed to generate a unique room code.');
  }

  createRoom({ profile, socketId, gridSize }) {
    const normalizedGrid = normalizeGridSize(gridSize);
    const roomCode = this.generateRoomCode();
    const host = createPlayer(profile, 'X', socketId);

    const room = {
      code: roomCode,
      mode: 'online',
      gridSize: normalizedGrid,
      winLength: getWinLength(normalizedGrid),
      board: createEmptyBoard(normalizedGrid),
      status: 'waiting',
      turn: 'X',
      startingSymbol: 'X',
      winner: null,
      winLine: [],
      moveCount: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      timerSeconds: this.moveTimerSeconds,
      turnDeadline: null,
      rematchVotes: new Set(),
      players: {
        X: host,
        O: null,
      },
      spectators: new Map(),
      chat: [],
      lastEvent: null,
      resultPersisted: false,
    };

    this.rooms.set(roomCode, room);

    return {
      room,
      token: host.token,
      symbol: host.symbol,
    };
  }

  getRoom(roomCode) {
    return this.rooms.get(String(roomCode || '').trim().toUpperCase()) || null;
  }

  getRoleByToken(room, token) {
    if (!room || !token) {
      return null;
    }

    if (room.players.X?.token === token) {
      return 'X';
    }

    if (room.players.O?.token === token) {
      return 'O';
    }

    return null;
  }

  startGameIfReady(room) {
    if (!room || room.status !== 'waiting') {
      return false;
    }

    if (!room.players.X || !room.players.O) {
      return false;
    }

    room.status = 'playing';
    room.turn = room.startingSymbol;
    room.turnDeadline = Date.now() + room.timerSeconds * 1000;
    room.updatedAt = Date.now();
    room.lastEvent = {
      type: 'gameStart',
      message: 'Match started.',
      createdAt: Date.now(),
    };

    return true;
  }

  joinRoom({ roomCode, profile, socketId }) {
    const room = this.getRoom(roomCode);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }

    const guest = createPlayer(profile, 'O', socketId);

    if (!room.players.O) {
      room.players.O = guest;
      room.updatedAt = Date.now();
      room.lastEvent = {
        type: 'playerJoin',
        message: `${guest.username} joined the room.`,
        createdAt: Date.now(),
      };
      this.startGameIfReady(room);

      return {
        ok: true,
        room,
        role: 'player',
        symbol: 'O',
        token: guest.token,
      };
    }

    const spectatorId = generateToken();
    room.spectators.set(socketId, {
      id: spectatorId,
      username: sanitizeUsername(profile?.username || `Spec${Math.floor(Math.random() * 1000)}`),
      avatar: sanitizeAvatar(profile?.avatar || DEFAULT_AVATAR),
      socketId,
      joinedAt: Date.now(),
    });

    room.updatedAt = Date.now();

    return {
      ok: true,
      room,
      role: 'spectator',
      spectatorId,
    };
  }

  reconnectPlayer({ roomCode, token, socketId, profile }) {
    const room = this.getRoom(roomCode);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }

    const symbol = this.getRoleByToken(room, token);
    if (!symbol) {
      return { ok: false, error: 'Invalid reconnect token.' };
    }

    const player = room.players[symbol];
    player.socketId = socketId;
    player.connected = true;
    player.disconnectedAt = null;

    if (profile?.username) {
      player.username = sanitizeUsername(profile.username);
    }
    if (profile?.avatar) {
      player.avatar = sanitizeAvatar(profile.avatar);
    }

    room.updatedAt = Date.now();
    room.lastEvent = {
      type: 'reconnect',
      message: `${player.username} reconnected.`,
      createdAt: Date.now(),
    };

    return {
      ok: true,
      room,
      role: 'player',
      symbol,
      token: player.token,
    };
  }

  addSpectator({ roomCode, profile, socketId }) {
    const room = this.getRoom(roomCode);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }

    const spectatorId = generateToken();
    room.spectators.set(socketId, {
      id: spectatorId,
      username: sanitizeUsername(profile?.username || `Spec${Math.floor(Math.random() * 1000)}`),
      avatar: sanitizeAvatar(profile?.avatar || DEFAULT_AVATAR),
      socketId,
      joinedAt: Date.now(),
    });

    room.updatedAt = Date.now();

    return {
      ok: true,
      room,
      role: 'spectator',
      spectatorId,
    };
  }

  buildRoomState(room) {
    return {
      code: room.code,
      mode: room.mode,
      gridSize: room.gridSize,
      winLength: room.winLength,
      board: room.board,
      status: room.status,
      turn: room.turn,
      startingSymbol: room.startingSymbol,
      winner: room.winner,
      winLine: room.winLine,
      moveCount: room.moveCount,
      timerSeconds: room.timerSeconds,
      timerRemaining: room.turnDeadline
        ? Math.max(0, Math.ceil((room.turnDeadline - Date.now()) / 1000))
        : room.timerSeconds,
      players: {
        X: room.players.X
          ? {
              username: room.players.X.username,
              avatar: room.players.X.avatar,
              connected: room.players.X.connected,
            }
          : null,
        O: room.players.O
          ? {
              username: room.players.O.username,
              avatar: room.players.O.avatar,
              connected: room.players.O.connected,
            }
          : null,
      },
      spectatorCount: room.spectators.size,
      chat: room.chat.slice(-40),
      lastEvent: room.lastEvent,
      updatedAt: room.updatedAt,
    };
  }

  buildSessionState(room, token, fallbackRole = 'spectator') {
    const symbol = this.getRoleByToken(room, token);
    const role = symbol ? 'player' : fallbackRole;
    return {
      role,
      symbol,
      token: symbol ? token : null,
      state: this.buildRoomState(room),
    };
  }

  applyMove(room, symbol, index, { isAuto = false } = {}) {
    if (!room || room.status !== 'playing') {
      return { ok: false, error: 'Game is not active.' };
    }

    const parsedIndex = Number(index);
    const maxIndex = room.gridSize * room.gridSize - 1;

    if (!Number.isInteger(parsedIndex) || parsedIndex < 0 || parsedIndex > maxIndex) {
      return { ok: false, error: 'Invalid move index.' };
    }

    if (room.board[parsedIndex]) {
      return { ok: false, error: 'Cell is already occupied.' };
    }

    if (room.turn !== symbol) {
      return { ok: false, error: 'Not your turn.' };
    }

    room.board[parsedIndex] = symbol;
    room.moveCount += 1;
    room.updatedAt = Date.now();

    const winner = checkWinnerFromMove(room.board, room.gridSize, room.winLength, parsedIndex, symbol);

    room.lastEvent = {
      type: isAuto ? 'autoMove' : 'move',
      symbol,
      index: parsedIndex,
      createdAt: Date.now(),
    };

    if (winner) {
      room.status = 'finished';
      room.winner = symbol;
      room.winLine = winner.winLine;
      room.turnDeadline = null;
      room.rematchVotes.clear();
      room.lastEvent = {
        type: 'win',
        symbol,
        index: parsedIndex,
        winLine: winner.winLine,
        createdAt: Date.now(),
      };

      return { ok: true, room, winner: symbol, isDraw: false, moveIndex: parsedIndex, isAuto };
    }

    if (isBoardFull(room.board)) {
      room.status = 'finished';
      room.winner = null;
      room.winLine = [];
      room.turnDeadline = null;
      room.rematchVotes.clear();
      room.lastEvent = {
        type: 'draw',
        index: parsedIndex,
        createdAt: Date.now(),
      };

      return { ok: true, room, winner: null, isDraw: true, moveIndex: parsedIndex, isAuto };
    }

    room.turn = room.turn === 'X' ? 'O' : 'X';
    room.turnDeadline = Date.now() + room.timerSeconds * 1000;

    return { ok: true, room, winner: null, isDraw: false, moveIndex: parsedIndex, isAuto };
  }

  makeMove({ roomCode, token, index }) {
    const room = this.getRoom(roomCode);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }

    if (room.status !== 'playing') {
      return { ok: false, error: 'Match is not in progress.' };
    }

    const symbol = this.getRoleByToken(room, token);
    if (!symbol) {
      return { ok: false, error: 'Player session is invalid.' };
    }

    const player = room.players[symbol];
    if (!player.connected) {
      return { ok: false, error: 'Reconnect to continue playing.' };
    }

    return this.applyMove(room, symbol, index, { isAuto: false });
  }

  addChat({ roomCode, token, senderName, senderAvatar, message, kind = 'text' }) {
    const room = this.getRoom(roomCode);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }

    const cleanText = String(message || '').trim().slice(0, 80);
    if (!cleanText) {
      return { ok: false, error: 'Message is empty.' };
    }

    let symbol = this.getRoleByToken(room, token);
    let username = '';
    let avatar = '';

    if (symbol) {
      username = room.players[symbol].username;
      avatar = room.players[symbol].avatar;
    } else {
      symbol = 'S';
      username = sanitizeUsername(senderName || 'Spectator');
      avatar = sanitizeAvatar(senderAvatar || DEFAULT_AVATAR);
    }

    const entry = {
      id: generateToken(),
      kind,
      message: cleanText,
      symbol,
      username,
      avatar,
      createdAt: Date.now(),
    };

    room.chat.push(entry);
    if (room.chat.length > 80) {
      room.chat.splice(0, room.chat.length - 80);
    }

    room.updatedAt = Date.now();

    return {
      ok: true,
      room,
      entry,
    };
  }

  requestRematch({ roomCode, token }) {
    const room = this.getRoom(roomCode);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }

    if (room.status !== 'finished') {
      return { ok: false, error: 'Rematch is only available after game end.' };
    }

    const symbol = this.getRoleByToken(room, token);
    if (!symbol) {
      return { ok: false, error: 'Invalid player session.' };
    }

    room.rematchVotes.add(symbol);
    room.updatedAt = Date.now();

    if (room.rematchVotes.size < 2) {
      room.lastEvent = {
        type: 'rematchVote',
        symbol,
        createdAt: Date.now(),
      };

      return {
        ok: true,
        room,
        started: false,
        votes: Array.from(room.rematchVotes),
      };
    }

    room.board = createEmptyBoard(room.gridSize);
    room.status = 'playing';
    room.winner = null;
    room.winLine = [];
    room.moveCount = 0;
    room.rematchVotes.clear();
    room.startingSymbol = room.startingSymbol === 'X' ? 'O' : 'X';
    room.turn = room.startingSymbol;
    room.turnDeadline = Date.now() + room.timerSeconds * 1000;
    room.updatedAt = Date.now();
    room.resultPersisted = false;
    room.lastEvent = {
      type: 'rematchStart',
      createdAt: Date.now(),
    };

    return {
      ok: true,
      room,
      started: true,
      votes: [],
    };
  }

  leaveBySocket(socketId) {
    const updates = [];

    this.rooms.forEach((room, code) => {
      let changed = false;

      if (room.players.X?.socketId === socketId) {
        room.players.X.connected = false;
        room.players.X.socketId = null;
        room.players.X.disconnectedAt = Date.now();
        changed = true;
      }

      if (room.players.O?.socketId === socketId) {
        room.players.O.connected = false;
        room.players.O.socketId = null;
        room.players.O.disconnectedAt = Date.now();
        changed = true;
      }

      if (room.spectators.delete(socketId)) {
        changed = true;
      }

      if (changed) {
        room.updatedAt = Date.now();
        room.lastEvent = {
          type: 'disconnect',
          message: 'A player disconnected.',
          createdAt: Date.now(),
        };
        updates.push(code);
      }
    });

    return updates;
  }

  tick(now = Date.now()) {
    const roomUpdates = [];

    this.rooms.forEach((room, code) => {
      let changed = false;
      let completedByForfeit = false;

      if (room.status === 'playing') {
        const disconnectTimedOut = ['X', 'O'].find((symbol) => {
          const player = room.players[symbol];
          return (
            player &&
            !player.connected &&
            player.disconnectedAt &&
            now - player.disconnectedAt >= this.disconnectGraceMs
          );
        });

        if (disconnectTimedOut && room.players.X && room.players.O) {
          room.status = 'finished';
          room.winner = disconnectTimedOut === 'X' ? 'O' : 'X';
          room.winLine = [];
          room.turnDeadline = null;
          room.rematchVotes.clear();
          room.updatedAt = now;
          room.lastEvent = {
            type: 'disconnectForfeit',
            loser: disconnectTimedOut,
            winner: room.winner,
            createdAt: now,
          };
          changed = true;
          completedByForfeit = true;
        }

        if (!completedByForfeit && room.turnDeadline && now >= room.turnDeadline) {
          const empties = [];
          for (let i = 0; i < room.board.length; i += 1) {
            if (!room.board[i]) {
              empties.push(i);
            }
          }
          if (empties.length > 0) {
            const randomIndex = empties[Math.floor(Math.random() * empties.length)];
            const result = this.applyMove(room, room.turn, randomIndex, { isAuto: true });
            if (result.ok) {
              room.lastEvent = {
                type: 'timeoutAutoMove',
                symbol: room.lastEvent?.symbol || room.turn,
                index: randomIndex,
                createdAt: now,
              };
              changed = true;
            }
          }
        }
      }

      const roomIsEmpty =
        !room.players.X?.connected &&
        !room.players.O?.connected &&
        room.spectators.size === 0;

      const idleTooLong = now - room.updatedAt > this.roomIdleMs;

      if (roomIsEmpty && idleTooLong) {
        this.rooms.delete(code);
        return;
      }

      if (changed) {
        roomUpdates.push(code);
      }
    });

    return roomUpdates;
  }
}

module.exports = {
  GameManager,
  sanitizeUsername,
  sanitizeAvatar,
  normalizeGridSize,
};

