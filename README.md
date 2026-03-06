# Neon Tic-Tac-Toe Arena

Modern real-time multiplayer Tic-Tac-Toe with adaptive board sizes, AI difficulty levels (hard uses minimax), roaster chat, sounds, leaderboard, and mobile-first UX.

## Tech Stack

- Frontend: HTML5, CSS3 (modern CSS), Vanilla JavaScript
- Backend: Node.js, Express.js, Socket.io
- Database: SQLite (`db/leaderboard.sqlite`)
- Deployment configs: Render, Railway, Vercel

## Features

- Landing page with animated gaming UI and smooth transitions
- Online multiplayer with room code create/join flow
- Realtime synchronized moves via WebSockets
- Reconnect support (session token + room reconnect)
- AI mode with `easy`, `medium`, and `hard (minimax + alpha-beta pruning)`
- Board sizes: `3x3`, `5x5`, `7x7` with adaptive win logic (`3`, `4`, `5` in a row)
- Move countdown timer with timeout auto-move fallback
- Rematch flow
- Roaster/chat system:
  - Emoji reactions
  - Quick messages
  - Custom text
  - Floating message bubbles near players
- Leaderboard with rating, wins/losses/draws, win streaks, best streak
- Player profile (username + avatar emoji)
- Mobile optimization:
  - Responsive layout
  - Touch-first board controls
  - Swipe gesture to open/close chat panel
- Sound effects with overlap-safe playback pool

## Project Structure

```text
tic-tac-toe/
  server/
    db.js
    gameManager.js
    leaderboardStore.js
    server.js
    socket.js

  public/
    index.html
    game.html
    leaderboard.html
    css/
      base.css
      game.css
      landing.css
      leaderboard.css
    js/
      ai.js
      api.js
      game.js
      gameCore.js
      index.js
      leaderboard.js
      navigation.js
      sound.js
      storage.js
    sounds/
      *.wav

  scripts/
    generate-sounds.js

  package.json
  .env.example
  render.yaml
  railway.json
  vercel.json
  Procfile
  README.md
```

## Setup (Step-by-Step)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Generate optimized sound assets:
   ```bash
   npm run generate:sounds
   ```
3. Copy env file:
   ```bash
   cp .env.example .env
   ```
   On Windows PowerShell:
   ```powershell
   Copy-Item .env.example .env
   ```
4. Start server (production):
   ```bash
   npm start
   ```
5. Dev mode (auto-reload):
   ```bash
   npm run dev
   ```
6. Open app:
   - `http://localhost:3000`

## Core Runtime Notes

- Socket.io transports: `websocket` + `polling`
- Move timer defaults to `20s`
- Rooms auto-clean after idle timeout
- Disconnect grace defaults to `60s`
- Leaderboard updates after each finished online match

## Environment Variables

- `PORT` (default `3000`)
- `MOVE_TIMER_SECONDS` (default `20`)
- `DISCONNECT_GRACE_MS` (default `60000`)
- `ROOM_IDLE_MS` (default `1800000`)

## API Endpoints

- `GET /api/health`
- `GET /api/leaderboard?limit=25`
- `POST /api/profile`
- `GET /api/rooms/:roomCode`

## Socket Events

Client -> Server:
- `createGame`
- `joinGame`
- `watchGame`
- `reconnectGame`
- `makeMove`
- `sendRoaster`
- `requestRematch`
- `leaveRoom`

Server -> Client:
- `room:update`
- `room:timer`
- `chat:new`

## Deployment

### Render
- Use included `render.yaml`
- Build command: `npm install && npm run generate:sounds`
- Start command: `npm start`

### Railway
- Use `railway.json`
- Ensure persistent volume if you want SQLite durability across redeploys

### Vercel
- Uses `vercel.json` routing to `server/server.js`
- For heavy real-time production workloads, Render/Railway are preferred due long-lived websocket process behavior

## Performance Notes

- Compact socket payloads and incremental timer events
- Optimistic move rendering on client for smoother feel under latency
- AI minimax depth adapted by board size to keep mobile responsiveness

## License

MIT
