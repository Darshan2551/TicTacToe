function setupSocket(io, { gameManager, leaderboardStore }) {
  const safeAck = (ack, payload) => {
    if (typeof ack === 'function') {
      ack(payload);
    }
  };

  const emitRoomState = (roomCode) => {
    const room = gameManager.getRoom(roomCode);
    if (!room) {
      return;
    }
    io.to(roomCode).emit('room:update', gameManager.buildRoomState(room));
  };

  const persistFinishedMatch = async (room) => {
    if (!room || room.status !== 'finished' || room.resultPersisted) {
      return;
    }

    if (!room.players.X || !room.players.O) {
      return;
    }

    room.resultPersisted = true;

    try {
      await leaderboardStore.recordResult({
        roomCode: room.code,
        gridSize: room.gridSize,
        playerX: {
          username: room.players.X.username,
          avatar: room.players.X.avatar,
        },
        playerO: {
          username: room.players.O.username,
          avatar: room.players.O.avatar,
        },
        winner: room.winner,
        isDraw: !room.winner,
      });
    } catch (err) {
      room.resultPersisted = false;
      console.error(`Failed to persist match result for room ${room.code}:`, err.message);
    }
  };

  io.on('connection', (socket) => {
    socket.on('createGame', async (payload = {}, ack) => {
      try {
        const result = gameManager.createRoom({
          profile: {
            username: payload.username,
            avatar: payload.avatar,
          },
          socketId: socket.id,
          gridSize: payload.gridSize,
        });

        const room = result.room;
        socket.join(room.code);
        socket.data.roomCode = room.code;
        socket.data.token = result.token;
        socket.data.role = 'player';
        socket.data.symbol = result.symbol;

        await leaderboardStore.ensureProfile(room.players.X.username, room.players.X.avatar);

        safeAck(ack, {
          ok: true,
          roomCode: room.code,
          role: 'player',
          symbol: result.symbol,
          token: result.token,
          state: gameManager.buildRoomState(room),
        });

        emitRoomState(room.code);
      } catch (err) {
        safeAck(ack, { ok: false, error: err.message || 'Could not create room.' });
      }
    });

    socket.on('joinGame', async (payload = {}, ack) => {
      try {
        const roomCode = String(payload.roomCode || '').trim().toUpperCase();
        if (!roomCode) {
          safeAck(ack, { ok: false, error: 'Room code is required.' });
          return;
        }

        const join = gameManager.joinRoom({
          roomCode,
          profile: {
            username: payload.username,
            avatar: payload.avatar,
          },
          socketId: socket.id,
        });

        if (!join.ok) {
          safeAck(ack, join);
          return;
        }

        socket.join(roomCode);
        socket.data.roomCode = roomCode;
        socket.data.role = join.role;

        if (join.role === 'player') {
          socket.data.symbol = join.symbol;
          socket.data.token = join.token;
          await leaderboardStore.ensureProfile(
            join.room.players[join.symbol].username,
            join.room.players[join.symbol].avatar
          );
        } else {
          socket.data.symbol = null;
          socket.data.token = null;
        }

        safeAck(ack, {
          ok: true,
          roomCode,
          role: join.role,
          symbol: join.symbol || null,
          token: join.token || null,
          state: gameManager.buildRoomState(join.room),
        });

        emitRoomState(roomCode);
      } catch (err) {
        safeAck(ack, { ok: false, error: err.message || 'Could not join room.' });
      }
    });

    socket.on('watchGame', (payload = {}, ack) => {
      const roomCode = String(payload.roomCode || '').trim().toUpperCase();
      if (!roomCode) {
        safeAck(ack, { ok: false, error: 'Room code is required.' });
        return;
      }

      const watch = gameManager.addSpectator({
        roomCode,
        profile: {
          username: payload.username,
          avatar: payload.avatar,
        },
        socketId: socket.id,
      });

      if (!watch.ok) {
        safeAck(ack, watch);
        return;
      }

      socket.join(roomCode);
      socket.data.roomCode = roomCode;
      socket.data.role = 'spectator';
      socket.data.symbol = null;
      socket.data.token = null;

      safeAck(ack, {
        ok: true,
        roomCode,
        role: 'spectator',
        state: gameManager.buildRoomState(watch.room),
      });

      emitRoomState(roomCode);
    });

    socket.on('reconnectGame', (payload = {}, ack) => {
      const roomCode = String(payload.roomCode || '').trim().toUpperCase();
      const token = String(payload.token || '').trim();

      if (!roomCode || !token) {
        safeAck(ack, { ok: false, error: 'Room code and token are required.' });
        return;
      }

      const reconnect = gameManager.reconnectPlayer({
        roomCode,
        token,
        socketId: socket.id,
        profile: {
          username: payload.username,
          avatar: payload.avatar,
        },
      });

      if (!reconnect.ok) {
        safeAck(ack, reconnect);
        return;
      }

      socket.join(roomCode);
      socket.data.roomCode = roomCode;
      socket.data.token = reconnect.token;
      socket.data.role = 'player';
      socket.data.symbol = reconnect.symbol;

      safeAck(ack, {
        ok: true,
        roomCode,
        role: 'player',
        symbol: reconnect.symbol,
        token: reconnect.token,
        state: gameManager.buildRoomState(reconnect.room),
      });

      emitRoomState(roomCode);
    });

    socket.on('makeMove', async (payload = {}, ack) => {
      const roomCode = String(payload.roomCode || socket.data.roomCode || '').trim().toUpperCase();
      const token = String(payload.token || socket.data.token || '').trim();

      if (!roomCode || !token) {
        safeAck(ack, { ok: false, error: 'Session is not ready.' });
        return;
      }

      const result = gameManager.makeMove({
        roomCode,
        token,
        index: payload.index,
      });

      if (!result.ok) {
        safeAck(ack, result);
        return;
      }

      if (result.room.status === 'finished') {
        await persistFinishedMatch(result.room);
      }

      emitRoomState(roomCode);

      safeAck(ack, {
        ok: true,
        state: gameManager.buildRoomState(result.room),
      });
    });

    socket.on('sendRoaster', (payload = {}, ack) => {
      const roomCode = String(payload.roomCode || socket.data.roomCode || '').trim().toUpperCase();
      if (!roomCode) {
        safeAck(ack, { ok: false, error: 'Room is required.' });
        return;
      }

      const added = gameManager.addChat({
        roomCode,
        token: String(payload.token || socket.data.token || '').trim(),
        senderName: payload.senderName,
        senderAvatar: payload.senderAvatar,
        message: payload.message,
        kind: payload.kind,
      });

      if (!added.ok) {
        safeAck(ack, added);
        return;
      }

      io.to(roomCode).emit('chat:new', added.entry);

      safeAck(ack, {
        ok: true,
        entry: added.entry,
      });
    });

    socket.on('requestRematch', (payload = {}, ack) => {
      const roomCode = String(payload.roomCode || socket.data.roomCode || '').trim().toUpperCase();
      const token = String(payload.token || socket.data.token || '').trim();

      if (!roomCode || !token) {
        safeAck(ack, { ok: false, error: 'Session is not valid.' });
        return;
      }

      const rematch = gameManager.requestRematch({ roomCode, token });
      if (!rematch.ok) {
        safeAck(ack, rematch);
        return;
      }

      if (rematch.started) {
        rematch.room.resultPersisted = false;
      }

      emitRoomState(roomCode);

      safeAck(ack, {
        ok: true,
        started: rematch.started,
        votes: rematch.votes,
      });
    });

    socket.on('leaveRoom', (payload = {}, ack) => {
      const roomCode = String(payload.roomCode || socket.data.roomCode || '').trim().toUpperCase();
      if (roomCode) {
        socket.leave(roomCode);
      }

      socket.data.roomCode = null;
      socket.data.token = null;
      socket.data.symbol = null;
      socket.data.role = null;

      safeAck(ack, { ok: true });
    });

    socket.on('disconnect', () => {
      const roomCodes = gameManager.leaveBySocket(socket.id);
      roomCodes.forEach((roomCode) => emitRoomState(roomCode));
    });
  });

  setInterval(async () => {
    const updatedRooms = gameManager.tick(Date.now());

    for (let i = 0; i < updatedRooms.length; i += 1) {
      const roomCode = updatedRooms[i];
      emitRoomState(roomCode);

      const room = gameManager.getRoom(roomCode);
      if (room?.status === 'finished') {
        await persistFinishedMatch(room);
      }
    }

    gameManager.rooms.forEach((room, roomCode) => {
      if (room.status === 'playing') {
        io.to(roomCode).emit('room:timer', {
          turn: room.turn,
          remaining: room.turnDeadline
            ? Math.max(0, Math.ceil((room.turnDeadline - Date.now()) / 1000))
            : room.timerSeconds,
        });
      }
    });
  }, 1000);
}

module.exports = {
  setupSocket,
};
