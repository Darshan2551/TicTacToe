(function attachApi(globalObj) {
  async function fetchJSON(url, options = {}) {
    const controller = new AbortController();
    const timeoutMs = options.timeoutMs || 8000;
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {}),
        },
        signal: controller.signal,
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message = payload.error || payload.message || `Request failed with status ${response.status}`;
        throw new Error(message);
      }
      return payload;
    } finally {
      clearTimeout(timeout);
    }
  }

  globalObj.TTTApi = {
    getHealth() {
      return fetchJSON('/api/health', { method: 'GET' });
    },

    getLeaderboard(limit = 25) {
      return fetchJSON(`/api/leaderboard?limit=${encodeURIComponent(limit)}`, { method: 'GET' });
    },

    getRoom(roomCode) {
      return fetchJSON(`/api/rooms/${encodeURIComponent(roomCode)}`, { method: 'GET' });
    },

    saveProfile(profile) {
      return fetchJSON('/api/profile', {
        method: 'POST',
        body: JSON.stringify(profile),
      });
    },
  };
})(window);
