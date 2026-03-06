require('dotenv').config();

const path = require('path');
const http = require('http');
const express = require('express');
const compression = require('compression');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const { Server } = require('socket.io');

const { openDatabase } = require('./db');
const { LeaderboardStore } = require('./leaderboardStore');
const { GameManager } = require('./gameManager');
const { setupSocket } = require('./socket');

async function bootstrap() {
  const app = express();
  const httpServer = http.createServer(app);

  const db = openDatabase();
  const leaderboardStore = new LeaderboardStore(db);
  await leaderboardStore.init();

  const gameManager = new GameManager({
    moveTimerSeconds: Number(process.env.MOVE_TIMER_SECONDS || 20),
    disconnectGraceMs: Number(process.env.DISCONNECT_GRACE_MS || 60000),
    roomIdleMs: Number(process.env.ROOM_IDLE_MS || 30 * 60 * 1000),
  });

  app.use(
    helmet({
      crossOriginResourcePolicy: false,
    })
  );
  app.use(cors());
  app.use(compression());
  app.use(express.json({ limit: '200kb' }));
  app.use(morgan('tiny'));

  const publicDir = path.join(__dirname, '..', 'public');
  app.use(express.static(publicDir));

  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptimeSec: Math.floor(process.uptime()),
      activeRooms: gameManager.rooms.size,
    });
  });

  app.get('/api/rooms/:roomCode', (req, res) => {
    const roomCode = String(req.params.roomCode || '').trim().toUpperCase();
    const room = gameManager.getRoom(roomCode);

    if (!room) {
      res.status(404).json({ ok: false, error: 'Room not found.' });
      return;
    }

    res.json({
      ok: true,
      room: {
        code: room.code,
        status: room.status,
        gridSize: room.gridSize,
        players: {
          X: room.players.X ? room.players.X.username : null,
          O: room.players.O ? room.players.O.username : null,
        },
        spectatorCount: room.spectators.size,
      },
    });
  });

  app.get('/api/leaderboard', async (req, res) => {
    try {
      const limit = Number(req.query.limit || 25);
      const topPlayers = await leaderboardStore.getTopPlayers(limit);
      res.json({ ok: true, players: topPlayers });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message || 'Failed to fetch leaderboard.' });
    }
  });

  app.post('/api/profile', async (req, res) => {
    try {
      const profile = await leaderboardStore.ensureProfile(req.body.username, req.body.avatar);
      res.json({ ok: true, profile });
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message || 'Invalid profile.' });
    }
  });

  app.get('/', (req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  app.get('/game', (req, res) => {
    res.sendFile(path.join(publicDir, 'game.html'));
  });

  app.get('/leaderboard', (req, res) => {
    res.sendFile(path.join(publicDir, 'leaderboard.html'));
  });

  app.use('/api/*path', (req, res) => {
    res.status(404).json({ ok: false, error: 'API endpoint not found.' });
  });

  const io = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
    transports: ['websocket', 'polling'],
    pingInterval: 10000,
    pingTimeout: 8000,
  });

  setupSocket(io, { gameManager, leaderboardStore });

  const PORT = Number(process.env.PORT || 3000);
  httpServer.listen(PORT, () => {
    console.log(`Tic-Tac-Toe server running at http://localhost:${PORT}`);
  });

  const shutdown = async () => {
    try {
      io.close();
      httpServer.close();
      await db.close();
      process.exit(0);
    } catch (err) {
      console.error('Shutdown error:', err);
      process.exit(1);
    }
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('Startup failed:', err);
  process.exit(1);
});
