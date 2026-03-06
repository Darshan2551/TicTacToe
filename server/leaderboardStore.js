function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
const DEFAULT_AVATAR = '\u{1F60E}';

function expectedScore(ratingA, ratingB) {
  return 1 / (1 + 10 ** ((ratingB - ratingA) / 400));
}

function calculateElo(ratingA, ratingB, resultA, kFactor = 24) {
  const expA = expectedScore(ratingA, ratingB);
  const expB = expectedScore(ratingB, ratingA);

  const newA = Math.round(ratingA + kFactor * (resultA - expA));
  const newB = Math.round(ratingB + kFactor * ((1 - resultA) - expB));

  return {
    ratingA: clamp(newA, 100, 4000),
    ratingB: clamp(newB, 100, 4000),
  };
}

class LeaderboardStore {
  constructor(database) {
    this.db = database;
  }

  async init() {
    await this.db.run(`
      CREATE TABLE IF NOT EXISTS players (
        username TEXT PRIMARY KEY COLLATE NOCASE,
        avatar TEXT NOT NULL DEFAULT '${DEFAULT_AVATAR}',
        wins INTEGER NOT NULL DEFAULT 0,
        losses INTEGER NOT NULL DEFAULT 0,
        draws INTEGER NOT NULL DEFAULT 0,
        win_streak INTEGER NOT NULL DEFAULT 0,
        best_streak INTEGER NOT NULL DEFAULT 0,
        rating INTEGER NOT NULL DEFAULT 1000,
        games_played INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      )
    `);

    await this.db.run(`
      CREATE TABLE IF NOT EXISTS matches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        room_code TEXT NOT NULL,
        grid_size INTEGER NOT NULL,
        result TEXT NOT NULL,
        player_x TEXT NOT NULL,
        player_o TEXT NOT NULL,
        winner TEXT,
        created_at TEXT NOT NULL
      )
    `);
  }

  async ensureProfile(username, avatar = DEFAULT_AVATAR) {
    const cleanName = String(username || '').trim();
    if (!cleanName) {
      throw new Error('Username is required.');
    }

    const now = new Date().toISOString();

    await this.db.run(
      `
      INSERT INTO players (username, avatar, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(username) DO UPDATE SET
        avatar = excluded.avatar,
        updated_at = excluded.updated_at
      `,
      [cleanName, avatar, now]
    );

    return this.db.get('SELECT * FROM players WHERE username = ?', [cleanName]);
  }

  async getTopPlayers(limit = 25) {
    const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.min(limit, 100)) : 25;

    return this.db.all(
      `
      SELECT username, avatar, wins, losses, draws, win_streak, best_streak, rating, games_played
      FROM players
      ORDER BY rating DESC, wins DESC, best_streak DESC, games_played DESC
      LIMIT ?
      `,
      [safeLimit]
    );
  }

  async recordResult({
    roomCode,
    gridSize,
    playerX,
    playerO,
    winner,
    isDraw,
  }) {
    const now = new Date().toISOString();

    await this.ensureProfile(playerX.username, playerX.avatar);
    await this.ensureProfile(playerO.username, playerO.avatar);

    const rowX = await this.db.get('SELECT * FROM players WHERE username = ?', [playerX.username]);
    const rowO = await this.db.get('SELECT * FROM players WHERE username = ?', [playerO.username]);

    let ratingX = rowX.rating;
    let ratingO = rowO.rating;

    if (isDraw) {
      const drawRatings = calculateElo(ratingX, ratingO, 0.5);
      ratingX = drawRatings.ratingA;
      ratingO = drawRatings.ratingB;

      await this.db.run(
        `
        UPDATE players
        SET draws = draws + 1,
            games_played = games_played + 1,
            win_streak = 0,
            rating = ?,
            updated_at = ?
        WHERE username = ?
        `,
        [ratingX, now, playerX.username]
      );

      await this.db.run(
        `
        UPDATE players
        SET draws = draws + 1,
            games_played = games_played + 1,
            win_streak = 0,
            rating = ?,
            updated_at = ?
        WHERE username = ?
        `,
        [ratingO, now, playerO.username]
      );
    } else {
      const winnerSymbol = winner;
      const xWon = winnerSymbol === 'X';
      const resultX = xWon ? 1 : 0;
      const ratingUpdate = calculateElo(ratingX, ratingO, resultX);
      ratingX = ratingUpdate.ratingA;
      ratingO = ratingUpdate.ratingB;

      if (xWon) {
        await this.db.run(
          `
          UPDATE players
          SET wins = wins + 1,
              games_played = games_played + 1,
              win_streak = win_streak + 1,
              best_streak = CASE WHEN win_streak + 1 > best_streak THEN win_streak + 1 ELSE best_streak END,
              rating = ?,
              updated_at = ?
          WHERE username = ?
          `,
          [ratingX, now, playerX.username]
        );

        await this.db.run(
          `
          UPDATE players
          SET losses = losses + 1,
              games_played = games_played + 1,
              win_streak = 0,
              rating = ?,
              updated_at = ?
          WHERE username = ?
          `,
          [ratingO, now, playerO.username]
        );
      } else {
        await this.db.run(
          `
          UPDATE players
          SET losses = losses + 1,
              games_played = games_played + 1,
              win_streak = 0,
              rating = ?,
              updated_at = ?
          WHERE username = ?
          `,
          [ratingX, now, playerX.username]
        );

        await this.db.run(
          `
          UPDATE players
          SET wins = wins + 1,
              games_played = games_played + 1,
              win_streak = win_streak + 1,
              best_streak = CASE WHEN win_streak + 1 > best_streak THEN win_streak + 1 ELSE best_streak END,
              rating = ?,
              updated_at = ?
          WHERE username = ?
          `,
          [ratingO, now, playerO.username]
        );
      }
    }

    const result = isDraw ? 'draw' : `${winner} won`;
    await this.db.run(
      `
      INSERT INTO matches (room_code, grid_size, result, player_x, player_o, winner, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
      [
        roomCode,
        gridSize,
        result,
        playerX.username,
        playerO.username,
        isDraw ? null : winner,
        now,
      ]
    );
  }
}

module.exports = {
  LeaderboardStore,
};
