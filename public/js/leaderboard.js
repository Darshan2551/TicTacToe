(function leaderboardPage(globalObj) {
  const DEFAULT_AVATAR = '\u{1F60E}';
  const tbody = document.querySelector('#leaderboardBody');
  const refreshBtn = document.querySelector('#refreshBtn');
  const toastRoot = document.querySelector('#toastRoot');

  function showToast(message, timeout = 2400) {
    if (!toastRoot) return;
    const item = document.createElement('div');
    item.className = 'toast-item';
    item.textContent = message;
    toastRoot.appendChild(item);
    setTimeout(() => item.remove(), timeout);
  }

  function rankClass(rank) {
    if (rank === 1) return 'top-1';
    if (rank === 2) return 'top-2';
    if (rank === 3) return 'top-3';
    return '';
  }

  function renderRows(players) {
    tbody.innerHTML = '';

    if (!players.length) {
      const row = document.createElement('tr');
      row.innerHTML = '<td colspan="9" class="empty-state">No players yet. Play a match to appear on the board.</td>';
      tbody.appendChild(row);
      return;
    }

    players.forEach((player, index) => {
      const rank = index + 1;
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><span class="rank-chip ${rankClass(rank)}">#${rank}</span></td>
        <td>${player.avatar || DEFAULT_AVATAR} ${player.username}</td>
        <td>${player.rating}</td>
        <td>${player.wins}</td>
        <td>${player.losses}</td>
        <td>${player.draws}</td>
        <td>${player.win_streak}</td>
        <td>${player.best_streak}</td>
        <td>${player.games_played}</td>
      `;
      tbody.appendChild(tr);
    });
  }

  async function loadLeaderboard() {
    refreshBtn.disabled = true;
    refreshBtn.textContent = 'Loading...';

    try {
      const response = await globalObj.TTTApi.getLeaderboard(50);
      renderRows(response.players || []);
    } catch (err) {
      renderRows([]);
      showToast(err.message || 'Failed to load leaderboard.');
    } finally {
      refreshBtn.disabled = false;
      refreshBtn.textContent = 'Refresh';
    }
  }

  refreshBtn?.addEventListener('click', () => {
    globalObj.TTTSound?.play?.('click');
    loadLeaderboard();
  });

  loadLeaderboard();
})(window);
