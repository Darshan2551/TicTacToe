(function gamePage(globalObj) {
  const query = new URLSearchParams(globalObj.location.search);
  const DEFAULT_AVATAR = '\u{1F60E}';
  const CONFETTI_COLORS = ['#2ad4ff', '#00f5c4', '#ffd166', '#ff607b', '#8ca7ff', '#ff9f68'];
  const requestedAction = String(query.get('action') || '').trim().toLowerCase();
  const requestedRoomCode = String(query.get('room') || '').trim().toUpperCase();
  const hasRequestedRoomCode = /^[A-Z0-9]{6}$/.test(requestedRoomCode);
  const hasExplicitCreateIntent = requestedAction === 'create';
  const hasExplicitJoinIntent = requestedAction === 'join' || hasRequestedRoomCode;

  const mode = query.get('mode') === 'ai' ? 'ai' : 'online';
  const gridSize = globalObj.TTTCore.normalizeGridSize(query.get('grid') || 3);
  const difficulty = String(query.get('difficulty') || 'medium').toLowerCase();

  const profileFromStorage = globalObj.TTTStorage.getProfile();
  const profile = globalObj.TTTStorage.saveProfile({
    username: query.get('username') || profileFromStorage.username,
    avatar: query.get('avatar') || profileFromStorage.avatar,
  });

  const state = {
    mode,
    roomCode: requestedRoomCode,
    action: requestedAction,
    role: 'player',
    symbol: mode === 'ai' ? 'X' : null,
    token: null,
    difficulty,
    gridSize,
    winLength: globalObj.TTTCore.getWinLength(gridSize),
    status: 'waiting',
    turn: 'X',
    board: globalObj.TTTCore.createBoard(gridSize),
    winner: null,
    winLine: [],
    players: {
      X: null,
      O: null,
    },
    spectatorCount: 0,
    timerSeconds: 20,
    timerRemaining: 20,
    pendingMove: null,
    lastBoardSnapshot: null,
    movePopIndices: new Set(),
    chatEntries: [],
    chatCollapsed: globalObj.innerWidth < 1120,
    onlineReady: false,
    socket: null,
    aiMoveTimeout: null,
    localTurnDeadline: null,
    localTimerInterval: null,
    gameStartPlayed: false,
    syncedRoomStateOnce: false,
    lastCelebrationKey: null,
    celebrationTimeout: null,
  };

  const dom = {
    modeBadge: document.querySelector('#modeBadge'),
    roomCodeBadge: document.querySelector('#roomCodeBadge'),
    connectionBadge: document.querySelector('#connectionBadge'),
    playerXCard: document.querySelector('#playerXCard'),
    playerOCard: document.querySelector('#playerOCard'),
    playerXName: document.querySelector('#playerXName'),
    playerOName: document.querySelector('#playerOName'),
    playerXMeta: document.querySelector('#playerXMeta'),
    playerOMeta: document.querySelector('#playerOMeta'),
    playerXConnection: document.querySelector('#playerXConnection'),
    playerOConnection: document.querySelector('#playerOConnection'),
    turnTimerBar: document.querySelector('#turnTimerBar'),
    turnTimerValue: document.querySelector('#turnTimerValue'),
    statusBanner: document.querySelector('#statusBanner'),
    rematchBtn: document.querySelector('#rematchBtn'),
    leaveRoomBtn: document.querySelector('#leaveRoomBtn'),
    boardGrid: document.querySelector('#boardGrid'),
    boardWrap: document.querySelector('#boardWrap'),
    chatPanel: document.querySelector('#chatPanel'),
    chatLog: document.querySelector('#chatLog'),
    chatInput: document.querySelector('#chatInput'),
    sendChatBtn: document.querySelector('#sendChatBtn'),
    spectatorCountTag: document.querySelector('#spectatorCountTag'),
    copyRoomBtn: document.querySelector('#copyRoomBtn'),
    shareRoomBtn: document.querySelector('#shareRoomBtn'),
    toggleSoundBtn: document.querySelector('#toggleSoundBtn'),
    mobileChatToggle: document.querySelector('#mobileChatToggle'),
    closeChatBtn: document.querySelector('#closeChatBtn'),
    chatBackdrop: document.querySelector('#chatBackdrop'),
    floatingBubbles: document.querySelector('#floatingBubbles'),
    winnerCelebration: document.querySelector('#winnerCelebration'),
    winnerText: document.querySelector('#winnerText'),
    confettiField: document.querySelector('#confettiField'),
    toastRoot: document.querySelector('#toastRoot'),
  };

  function showToast(message, timeout = 2600) {
    const item = document.createElement('div');
    item.className = 'toast-item';
    item.textContent = message;
    dom.toastRoot.appendChild(item);
    setTimeout(() => item.remove(), timeout);
  }

  function formatPlayer(player, fallbackName) {
    if (!player) {
      return {
        name: fallbackName,
        avatar: DEFAULT_AVATAR,
        connected: false,
      };
    }

    return {
      name: player.username || fallbackName,
      avatar: player.avatar || DEFAULT_AVATAR,
      connected: player.connected !== false,
    };
  }

  function modeLabel() {
    if (state.mode === 'ai') {
      return `Mode: AI (${state.difficulty})`;
    }
    return state.role === 'spectator' ? 'Mode: Spectator Online' : 'Mode: Online Multiplayer';
  }

  function setConnectionBadge(text, connected = false) {
    dom.connectionBadge.textContent = text;
    dom.connectionBadge.style.borderColor = connected
      ? 'rgba(0, 208, 132, 0.56)'
      : 'rgba(255, 96, 123, 0.45)';
  }

  function setSoundButtonLabel() {
    dom.toggleSoundBtn.textContent = `Sound: ${globalObj.TTTSound.enabled ? 'On' : 'Off'}`;
  }

  function safeRoomCode() {
    return state.roomCode || 'LOCAL';
  }

  function updateRoomBadge() {
    dom.modeBadge.textContent = modeLabel();
    dom.roomCodeBadge.textContent = `Room: ${safeRoomCode()}`;
  }

  function isMobileLayout() {
    return globalObj.innerWidth < 1120;
  }

  function renderChatVisibility() {
    const shouldCollapse = isMobileLayout() ? state.chatCollapsed : false;
    dom.chatPanel.classList.toggle('mobile-collapsed', shouldCollapse);
    dom.chatBackdrop.classList.toggle('active', isMobileLayout() && !shouldCollapse);
    dom.mobileChatToggle.textContent = shouldCollapse ? 'Chat' : 'Close Chat';
  }

  function hideWinnerCelebration() {
    if (state.celebrationTimeout) {
      globalObj.clearTimeout(state.celebrationTimeout);
      state.celebrationTimeout = null;
    }
    dom.winnerCelebration.classList.remove('active');
    dom.confettiField.innerHTML = '';
  }

  function getWinnerMessage() {
    if (!state.winner) {
      return 'Draw Match!';
    }

    if (state.mode === 'ai') {
      return state.winner === 'X' ? 'You Win!' : 'AI Wins!';
    }

    if (state.role === 'spectator') {
      return `${state.winner} Wins!`;
    }

    return state.winner === state.symbol ? 'You Win!' : 'Opponent Wins!';
  }

  function triggerWinnerCelebration() {
    if (state.status !== 'finished') {
      return;
    }

    const boardKey = Array.isArray(state.board) ? state.board.map((cell) => cell || '-').join('') : '';
    const celebrationKey = `${safeRoomCode()}|${state.winner || 'draw'}|${boardKey}`;
    if (state.lastCelebrationKey === celebrationKey) {
      return;
    }

    state.lastCelebrationKey = celebrationKey;
    dom.winnerText.textContent = getWinnerMessage();
    dom.confettiField.innerHTML = '';

    const pieces = 64;
    for (let i = 0; i < pieces; i += 1) {
      const piece = document.createElement('span');
      piece.className = 'confetti-piece';
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
      piece.style.setProperty('--drift', `${Math.floor(Math.random() * 140 - 70)}px`);
      piece.style.setProperty('--fall-ms', `${1400 + Math.floor(Math.random() * 900)}ms`);
      piece.style.setProperty('--delay-ms', `${Math.floor(Math.random() * 360)}ms`);
      dom.confettiField.appendChild(piece);
    }

    dom.winnerCelebration.classList.add('active');
    state.celebrationTimeout = globalObj.setTimeout(() => {
      hideWinnerCelebration();
    }, 2500);
  }

  function playerCanMove() {
    if (state.status !== 'playing') return false;

    if (state.mode === 'ai') {
      return state.turn === 'X';
    }

    return state.role === 'player' && state.symbol === state.turn;
  }

  function getEffectiveBoardValue(index) {
    if (state.board[index]) {
      return state.board[index];
    }

    if (state.pendingMove === index && state.symbol) {
      return state.symbol;
    }

    return null;
  }

  function ensureBoardGrid() {
    const requiredCount = state.gridSize * state.gridSize;
    if (dom.boardGrid.childElementCount === requiredCount) {
      return;
    }

    dom.boardGrid.innerHTML = '';
    dom.boardGrid.style.gridTemplateColumns = `repeat(${state.gridSize}, minmax(0, 1fr))`;

    for (let i = 0; i < requiredCount; i += 1) {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'cell';
      cell.setAttribute('data-index', String(i));
      dom.boardGrid.appendChild(cell);
    }
  }

  function renderBoard() {
    ensureBoardGrid();
    const cells = dom.boardGrid.querySelectorAll('.cell');

    for (let i = 0; i < cells.length; i += 1) {
      const cell = cells[i];
      const value = getEffectiveBoardValue(i);
      const clickable = !state.board[i] && playerCanMove() && !state.pendingMove;

      cell.textContent = value || '';
      cell.classList.toggle('x', value === 'X');
      cell.classList.toggle('o', value === 'O');
      cell.classList.toggle('disabled', !clickable);
      cell.classList.toggle('pending', state.pendingMove === i && !state.board[i]);
      cell.classList.toggle('win', state.winLine.includes(i));
      cell.classList.toggle('pop', state.movePopIndices.has(i));
    }
  }

  function renderPlayers() {
    const playerX = formatPlayer(state.players.X, 'Waiting for Player X');
    const playerO = formatPlayer(state.players.O, state.mode === 'ai' ? 'Neon Bot' : 'Waiting for Player O');

    dom.playerXName.textContent = `${playerX.avatar} ${playerX.name}`;
    dom.playerOName.textContent = `${playerO.avatar} ${playerO.name}`;

    dom.playerXMeta.textContent = 'Symbol X';
    dom.playerOMeta.textContent = 'Symbol O';

    dom.playerXConnection.classList.toggle('online', playerX.connected);
    dom.playerOConnection.classList.toggle('online', playerO.connected);

    dom.playerXCard.classList.toggle('active', state.turn === 'X' && state.status === 'playing');
    dom.playerOCard.classList.toggle('active', state.turn === 'O' && state.status === 'playing');
  }

  function renderStatus() {
    if (state.status === 'waiting') {
      dom.statusBanner.textContent = state.mode === 'ai'
        ? 'Ready. Your turn to start.'
        : 'Waiting for second player to join...';
      return;
    }

    if (state.status === 'playing') {
      if (state.mode === 'ai') {
        dom.statusBanner.textContent = state.turn === 'X'
          ? 'Your turn'
          : `AI (${state.difficulty}) is thinking...`;
      } else if (state.role === 'spectator') {
        dom.statusBanner.textContent = `${state.turn}'s turn. You are spectating.`;
      } else {
        dom.statusBanner.textContent = state.turn === state.symbol ? 'Your turn' : 'Opponent turn';
      }
      return;
    }

    if (state.status === 'finished') {
      if (!state.winner) {
        dom.statusBanner.textContent = 'Draw game.';
      } else if (state.mode === 'ai') {
        dom.statusBanner.textContent = state.winner === 'X' ? 'You won this round.' : 'AI won this round.';
      } else if (state.role === 'spectator') {
        dom.statusBanner.textContent = `${state.winner} won this match.`;
      } else {
        dom.statusBanner.textContent = state.winner === state.symbol ? 'You won this round.' : 'You lost this round.';
      }
    }
  }

  function renderTimer() {
    const remaining = Math.max(0, Number(state.timerRemaining) || 0);
    dom.turnTimerValue.textContent = `${remaining}`;
    const ratio = state.timerSeconds > 0 ? Math.max(0, Math.min(1, remaining / state.timerSeconds)) : 0;
    dom.turnTimerBar.style.transform = `scaleX(${ratio})`;

    if (remaining <= 5) {
      dom.turnTimerBar.style.background = 'linear-gradient(90deg, rgba(255, 96, 123, 0.88), rgba(255, 209, 102, 0.9))';
    } else {
      dom.turnTimerBar.style.background = 'linear-gradient(90deg, rgba(0, 245, 196, 0.82), rgba(42, 212, 255, 0.82))';
    }
  }

  function renderChat() {
    dom.chatLog.innerHTML = '';

    const entries = state.chatEntries.slice(-50);
    entries.forEach((entry) => {
      const item = document.createElement('div');
      item.className = 'chat-item';
      const t = new Date(entry.createdAt || Date.now());
      const time = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;

      const row = document.createElement('div');
      const strong = document.createElement('strong');
      strong.textContent = entry.username || 'Player';
      row.textContent = `${entry.avatar || DEFAULT_AVATAR} `;
      row.appendChild(strong);
      row.appendChild(document.createTextNode(`: ${entry.message || ''}`));

      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = time;

      item.appendChild(row);
      item.appendChild(meta);
      dom.chatLog.appendChild(item);
    });

    dom.chatLog.scrollTop = dom.chatLog.scrollHeight;
    dom.spectatorCountTag.textContent = `Spectators: ${state.spectatorCount || 0}`;
  }

  function renderAll() {
    updateRoomBadge();
    renderPlayers();
    renderTimer();
    renderBoard();
    renderStatus();
    renderChat();
    renderChatVisibility();
  }

  function markMoveAnimation(indices) {
    state.movePopIndices = new Set(indices);
    renderBoard();
    globalObj.setTimeout(() => {
      state.movePopIndices.clear();
      renderBoard();
    }, 220);
  }

  function detectBoardDiff(newBoard) {
    if (!Array.isArray(state.lastBoardSnapshot)) {
      state.lastBoardSnapshot = [...newBoard];
      return [];
    }

    const changed = [];
    for (let i = 0; i < newBoard.length; i += 1) {
      if (state.lastBoardSnapshot[i] !== newBoard[i]) {
        changed.push(i);
      }
    }

    state.lastBoardSnapshot = [...newBoard];
    return changed;
  }

  function applyWinLossSounds(previousStatus) {
    if (previousStatus !== 'finished' && state.status === 'finished') {
      if (!state.winner) {
        globalObj.TTTSound.play('draw', { volume: 0.7 });
      } else if (state.mode === 'ai') {
        globalObj.TTTSound.play(state.winner === 'X' ? 'win' : 'lose', { volume: 0.78 });
      } else if (state.role === 'player') {
        globalObj.TTTSound.play(state.winner === state.symbol ? 'win' : 'lose', { volume: 0.78 });
      } else {
        globalObj.TTTSound.play('notify', { volume: 0.6 });
      }

      triggerWinnerCelebration();
      return;
    }

    if (state.status !== 'finished') {
      state.lastCelebrationKey = null;
      hideWinnerCelebration();
    }
  }

  function applyRoomState(incoming) {
    const previousStatus = state.status;

    const boardDiff = detectBoardDiff(incoming.board || state.board);

    state.gridSize = incoming.gridSize;
    state.winLength = incoming.winLength;
    state.board = [...incoming.board];
    state.status = incoming.status;
    state.turn = incoming.turn;
    state.winner = incoming.winner;
    state.winLine = incoming.winLine || [];
    state.players = incoming.players || state.players;
    state.spectatorCount = incoming.spectatorCount || 0;
    state.timerSeconds = incoming.timerSeconds || state.timerSeconds;
    state.timerRemaining = incoming.timerRemaining ?? state.timerRemaining;
    state.chatEntries = Array.isArray(incoming.chat) ? incoming.chat : state.chatEntries;

    if (!state.gameStartPlayed && state.status === 'playing') {
      state.gameStartPlayed = true;
      globalObj.TTTSound.play('start', { volume: 0.7 });
    }

    if (boardDiff.length) {
      markMoveAnimation(boardDiff);
      globalObj.TTTSound.play('move', { volume: 0.62 });
      if (state.pendingMove !== null && state.board[state.pendingMove] === state.symbol) {
        state.pendingMove = null;
      }
    }

    if (state.pendingMove !== null && state.board[state.pendingMove]) {
      state.pendingMove = null;
    }

    applyWinLossSounds(previousStatus);
    renderAll();
  }

  function addChatEntry(entry) {
    state.chatEntries.push(entry);
    if (state.chatEntries.length > 80) {
      state.chatEntries.splice(0, state.chatEntries.length - 80);
    }

    renderChat();
    showFloatingBubble(entry);
    globalObj.TTTSound.play('notify', { volume: 0.5, cooldownMs: 180 });
  }

  function showFloatingBubble(entry) {
    const bubble = document.createElement('div');
    bubble.className = 'float-bubble';
    bubble.textContent = `${entry.avatar || DEFAULT_AVATAR} ${entry.message}`;

    let targetRect;
    if (entry.symbol === 'X') {
      targetRect = dom.playerXCard.getBoundingClientRect();
    } else if (entry.symbol === 'O') {
      targetRect = dom.playerOCard.getBoundingClientRect();
    } else {
      targetRect = dom.boardWrap.getBoundingClientRect();
    }

    const left = Math.max(8, Math.min(window.innerWidth - 190, targetRect.left + targetRect.width * 0.45));
    const top = Math.max(12, targetRect.top - 8);

    bubble.style.left = `${left}px`;
    bubble.style.top = `${top}px`;

    dom.floatingBubbles.appendChild(bubble);
    globalObj.setTimeout(() => bubble.remove(), 2200);
  }

  function updateLocalTimer() {
    if (!state.localTurnDeadline || state.status !== 'playing') {
      state.timerRemaining = state.timerSeconds;
      renderTimer();
      return;
    }

    const seconds = Math.max(0, Math.ceil((state.localTurnDeadline - Date.now()) / 1000));
    state.timerRemaining = seconds;
    renderTimer();

    if (seconds <= 0) {
      const openMoves = globalObj.TTTCore.availableMoves(state.board);
      if (!openMoves.length) {
        return;
      }

      if (state.mode === 'ai') {
        const auto = globalObj.TTTCore.randomChoice(openMoves);
        if (auto !== null) {
          processLocalMove(auto, state.turn, true);
        }
      }
    }
  }

  function scheduleAiTurn() {
    if (state.mode !== 'ai' || state.status !== 'playing' || state.turn !== 'O') {
      return;
    }

    if (state.aiMoveTimeout) {
      globalObj.clearTimeout(state.aiMoveTimeout);
    }

    state.aiMoveTimeout = globalObj.setTimeout(() => {
      const move = globalObj.TTTAI.chooseMove({
        board: [...state.board],
        size: state.gridSize,
        difficulty: state.difficulty,
        aiSymbol: 'O',
        humanSymbol: 'X',
      });

      if (move !== null && move !== undefined) {
        processLocalMove(move, 'O', false);
      }
    }, 280 + Math.floor(Math.random() * 320));
  }

  function processLocalMove(index, symbol, isTimeoutMove = false) {
    if (state.status !== 'playing') return;
    if (state.turn !== symbol) return;
    if (state.board[index]) return;

    const previousStatus = state.status;

    state.board[index] = symbol;
    markMoveAnimation([index]);
    globalObj.TTTSound.play('move', { volume: 0.62 });

    const winnerState = globalObj.TTTCore.checkWinnerFromMove(
      state.board,
      state.gridSize,
      state.winLength,
      index
    );

    if (winnerState?.winner) {
      state.status = 'finished';
      state.winner = winnerState.winner;
      state.winLine = winnerState.winLine;
      state.localTurnDeadline = null;
      applyWinLossSounds(previousStatus);
      renderAll();
      return;
    }

    if (globalObj.TTTCore.isDraw(state.board)) {
      state.status = 'finished';
      state.winner = null;
      state.winLine = [];
      state.localTurnDeadline = null;
      applyWinLossSounds(previousStatus);
      renderAll();
      return;
    }

    state.turn = state.turn === 'X' ? 'O' : 'X';
    state.localTurnDeadline = Date.now() + state.timerSeconds * 1000;

    if (isTimeoutMove) {
      showToast(`${symbol} timed out, random move applied.`);
    }

    renderAll();
    scheduleAiTurn();
  }

  function resetLocalGame() {
    state.status = 'playing';
    state.winner = null;
    state.winLine = [];
    state.lastCelebrationKey = null;
    hideWinnerCelebration();
    state.turn = state.turn === 'X' ? 'O' : 'X';
    state.board = globalObj.TTTCore.createBoard(state.gridSize);
    state.pendingMove = null;
    state.localTurnDeadline = Date.now() + state.timerSeconds * 1000;
    state.lastBoardSnapshot = [...state.board];
    globalObj.TTTSound.play('start', { volume: 0.7 });
    renderAll();
    scheduleAiTurn();
  }

  async function copyRoomCode() {
    try {
      await navigator.clipboard.writeText(safeRoomCode());
      showToast('Room code copied.');
      globalObj.TTTSound.play('click', { volume: 0.38 });
    } catch (err) {
      showToast('Copy failed on this browser.');
    }
  }

  async function shareRoomCode() {
    const text = `Join my Tic-Tac-Toe room: ${safeRoomCode()}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Neon Tic-Tac-Toe Room',
          text,
          url: `${location.origin}/game?mode=online&action=join&room=${encodeURIComponent(safeRoomCode())}`,
        });
        return;
      } catch (err) {
        // ignored
      }
    }

    copyRoomCode();
  }

  function setChatCollapsed(collapsed) {
    state.chatCollapsed = Boolean(collapsed);
    renderChatVisibility();
  }

  function toggleChatPanel() {
    setChatCollapsed(!state.chatCollapsed);
  }

  function bindHorizontalSwipe(element) {
    let startX = 0;
    let startY = 0;

    element.addEventListener('touchstart', (event) => {
      const touch = event.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
    }, { passive: true });

    element.addEventListener('touchend', (event) => {
      const touch = event.changedTouches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy)) return;

      if (dx < 0) {
        setChatCollapsed(false);
      } else {
        setChatCollapsed(true);
      }
    }, { passive: true });
  }

  function wireSwipeGestures() {
    bindHorizontalSwipe(dom.boardWrap);
    bindHorizontalSwipe(dom.chatPanel);
  }

  function parseServerError(response) {
    return response?.error || 'Operation failed.';
  }

  function generateId() {
    if (globalObj.crypto && typeof globalObj.crypto.randomUUID === 'function') {
      return globalObj.crypto.randomUUID();
    }
    return `id-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  }

  function emitWithAck(eventName, payload, timeoutMs = 9000) {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Request timeout.'));
      }, timeoutMs);

      state.socket.emit(eventName, payload, (response) => {
        clearTimeout(timeout);
        if (!response || response.ok === false) {
          reject(new Error(parseServerError(response)));
          return;
        }
        resolve(response);
      });
    });
  }

  async function reconnectOnlineSession(session, roomCode) {
    const response = await emitWithAck('reconnectGame', {
      roomCode,
      token: session.token,
      username: profile.username,
      avatar: profile.avatar,
    });

    state.role = response.role;
    state.symbol = response.symbol;
    state.token = response.token;
    state.roomCode = response.roomCode;
    state.onlineReady = true;
    state.syncedRoomStateOnce = true;

    globalObj.TTTStorage.saveSession({
      roomCode: state.roomCode,
      token: state.token,
      symbol: state.symbol,
      role: state.role,
      username: profile.username,
      avatar: profile.avatar,
    });

    applyRoomState(response.state);
    setConnectionBadge('Online', true);
    showToast('Reconnected to room.');
  }

  async function initializeOnlineByIntent() {
    const savedSession = globalObj.TTTStorage.getSession();

    if (
      savedSession?.roomCode &&
      savedSession?.token &&
      !hasExplicitCreateIntent &&
      !hasExplicitJoinIntent
    ) {
      try {
        await reconnectOnlineSession(savedSession, savedSession.roomCode);
        return;
      } catch (err) {
        globalObj.TTTStorage.clearSession();
      }
    }

    if (hasExplicitCreateIntent) {
      const createResponse = await emitWithAck('createGame', {
        username: profile.username,
        avatar: profile.avatar,
        gridSize: state.gridSize,
      });

      state.role = createResponse.role;
      state.symbol = createResponse.symbol;
      state.token = createResponse.token;
      state.roomCode = createResponse.roomCode;
      state.onlineReady = true;
      state.syncedRoomStateOnce = true;

      globalObj.TTTStorage.saveSession({
        roomCode: state.roomCode,
        token: state.token,
        symbol: state.symbol,
        role: state.role,
        username: profile.username,
        avatar: profile.avatar,
      });

      applyRoomState(createResponse.state);
      setConnectionBadge('Online', true);
      showToast(`Room created: ${state.roomCode}`);
      return;
    }

    const joinRoomCode = hasRequestedRoomCode ? requestedRoomCode : state.roomCode;
    if (!joinRoomCode) {
      throw new Error('Room code missing.');
    }

    const joinResponse = await emitWithAck('joinGame', {
      roomCode: joinRoomCode,
      username: profile.username,
      avatar: profile.avatar,
    });

    state.role = joinResponse.role;
    state.symbol = joinResponse.symbol;
    state.token = joinResponse.token;
    state.roomCode = joinResponse.roomCode;
    state.onlineReady = true;
    state.syncedRoomStateOnce = true;

    if (state.role === 'player') {
      globalObj.TTTStorage.saveSession({
        roomCode: state.roomCode,
        token: state.token,
        symbol: state.symbol,
        role: state.role,
        username: profile.username,
        avatar: profile.avatar,
      });
    }

    applyRoomState(joinResponse.state);
    setConnectionBadge('Online', true);

    if (state.role === 'spectator') {
      showToast('Room full. Joined as spectator.');
    } else {
      showToast(`Joined room ${state.roomCode}.`);
    }
  }

  async function reconnectCurrentRoom() {
    if (!state.roomCode || !state.token) {
      return initializeOnlineByIntent();
    }

    const response = await emitWithAck('reconnectGame', {
      roomCode: state.roomCode,
      token: state.token,
      username: profile.username,
      avatar: profile.avatar,
    });

    state.role = response.role;
    state.symbol = response.symbol;
    state.token = response.token;
    state.roomCode = response.roomCode;
    state.onlineReady = true;

    applyRoomState(response.state);
    setConnectionBadge('Online', true);
  }

  function handleOnlineSocket() {
    state.socket = io({
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 500,
      reconnectionAttempts: 12,
      timeout: 10000,
    });

    state.socket.on('connect', async () => {
      setConnectionBadge('Connected', true);

      try {
        if (!state.syncedRoomStateOnce) {
          await initializeOnlineByIntent();
        } else {
          await reconnectCurrentRoom();
        }
      } catch (err) {
        showToast(err.message || 'Could not initialize online session.');
        setConnectionBadge('Session error', false);
      }
    });

    state.socket.on('disconnect', () => {
      setConnectionBadge('Reconnecting...', false);
    });

    state.socket.on('connect_error', () => {
      setConnectionBadge('Connection issue', false);
    });

    state.socket.on('room:update', (roomState) => {
      applyRoomState(roomState);
    });

    state.socket.on('room:timer', (timerState) => {
      if (state.status !== 'playing') {
        return;
      }
      state.turn = timerState.turn;
      state.timerRemaining = timerState.remaining;
      renderTimer();
      renderPlayers();
      renderStatus();
    });

    state.socket.on('chat:new', (entry) => {
      addChatEntry(entry);
    });
  }

  async function sendRoasterMessage(text) {
    const message = String(text || '').trim().slice(0, 80);
    if (!message) return;

    if (state.mode === 'ai') {
      const entry = {
        id: generateId(),
        message,
        symbol: 'X',
        username: profile.username,
        avatar: profile.avatar,
        createdAt: Date.now(),
      };

      addChatEntry(entry);

      const aiReplies = ['You Got Lucky!', 'Not bad.', 'Rematch?', 'Calculated.', 'Nice Move!'];
      globalObj.setTimeout(() => {
        addChatEntry({
          id: generateId(),
          message: aiReplies[Math.floor(Math.random() * aiReplies.length)],
          symbol: 'O',
          username: `Neon Bot (${state.difficulty})`,
          avatar: '\u{1F916}',
          createdAt: Date.now(),
        });
      }, 500 + Math.floor(Math.random() * 500));
      return;
    }

    if (!state.socket || !state.roomCode) return;

    try {
      await emitWithAck('sendRoaster', {
        roomCode: state.roomCode,
        token: state.token,
        senderName: profile.username,
        senderAvatar: profile.avatar,
        message,
        kind: message.length <= 3 ? 'emoji' : 'text',
      });
    } catch (err) {
      showToast(err.message || 'Message failed.');
    }
  }

  function onBoardClick(event) {
    const cell = event.target.closest('.cell');
    if (!cell) return;

    const index = Number(cell.getAttribute('data-index'));
    if (!Number.isInteger(index)) return;

    if (!playerCanMove()) {
      return;
    }

    if (state.board[index]) {
      return;
    }

    if (state.mode === 'ai') {
      processLocalMove(index, 'X', false);
      return;
    }

    if (!state.socket || !state.roomCode || !state.token || state.pendingMove !== null) {
      return;
    }

    state.pendingMove = index;
    renderBoard();

    emitWithAck('makeMove', {
      roomCode: state.roomCode,
      token: state.token,
      index,
    }).catch((err) => {
      state.pendingMove = null;
      renderBoard();
      showToast(err.message || 'Move rejected.');
    });
  }

  function wireActions() {
    dom.boardGrid.addEventListener('click', onBoardClick);

    dom.copyRoomBtn.addEventListener('click', copyRoomCode);
    dom.shareRoomBtn.addEventListener('click', shareRoomCode);

    dom.toggleSoundBtn.addEventListener('click', () => {
      const enabled = globalObj.TTTSound.toggle();
      setSoundButtonLabel();
      showToast(enabled ? 'Sound enabled.' : 'Sound muted.');
    });

    dom.mobileChatToggle.addEventListener('click', toggleChatPanel);
    dom.closeChatBtn.addEventListener('click', () => setChatCollapsed(true));
    dom.chatBackdrop.addEventListener('click', () => setChatCollapsed(true));

    dom.sendChatBtn.addEventListener('click', async () => {
      const text = dom.chatInput.value;
      dom.chatInput.value = '';
      await sendRoasterMessage(text);
    });

    dom.chatInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        dom.sendChatBtn.click();
      }
    });

    document.querySelectorAll('[data-roast]').forEach((button) => {
      button.addEventListener('click', () => {
        globalObj.TTTSound.play('click', { volume: 0.36 });
        sendRoasterMessage(button.getAttribute('data-roast'));
      });
    });

    dom.leaveRoomBtn.addEventListener('click', () => {
      if (state.mode === 'online' && state.socket) {
        state.socket.emit('leaveRoom', { roomCode: state.roomCode });
      }
      globalObj.TTTStorage.clearSession();
      globalObj.TTTNavigation.navigate('/');
    });

    dom.rematchBtn.addEventListener('click', async () => {
      if (state.mode === 'ai') {
        resetLocalGame();
        return;
      }

      if (!state.socket || !state.roomCode || !state.token) return;

      try {
        const response = await emitWithAck('requestRematch', {
          roomCode: state.roomCode,
          token: state.token,
        });
        if (!response.started) {
          showToast('Rematch vote sent. Waiting for opponent.');
        }
      } catch (err) {
        showToast(err.message || 'Could not request rematch.');
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && isMobileLayout() && !state.chatCollapsed) {
        setChatCollapsed(true);
      }
    });

    wireSwipeGestures();
  }

  function initializeAIMode() {
    state.roomCode = 'AI-LOCAL';
    state.status = 'playing';
    state.lastCelebrationKey = null;
    hideWinnerCelebration();
    state.turn = 'X';
    state.timerSeconds = 20;
    state.timerRemaining = 20;
    state.players = {
      X: {
        username: profile.username,
        avatar: profile.avatar,
        connected: true,
      },
      O: {
        username: `Neon Bot (${state.difficulty})`,
        avatar: '\u{1F916}',
        connected: true,
      },
    };
    state.board = globalObj.TTTCore.createBoard(state.gridSize);
    state.lastBoardSnapshot = [...state.board];
    state.localTurnDeadline = Date.now() + state.timerSeconds * 1000;
    state.localTimerInterval = globalObj.setInterval(updateLocalTimer, 220);

    setConnectionBadge('Local Match', true);
    globalObj.TTTSound.play('start', { volume: 0.7 });
    renderAll();
  }

  function initializeOnlineMode() {
    state.status = 'waiting';
    state.lastCelebrationKey = null;
    hideWinnerCelebration();
    state.players = {
      X: {
        username: profile.username,
        avatar: profile.avatar,
        connected: true,
      },
      O: null,
    };

    const shouldUseSavedSession = !hasExplicitCreateIntent && !hasExplicitJoinIntent;
    const session = globalObj.TTTStorage.getSession();
    if (shouldUseSavedSession && session?.roomCode) {
      state.roomCode = String(session.roomCode).trim().toUpperCase();
      state.token = session.token;
      state.symbol = session.symbol;
      state.role = session.role;
    }

    setConnectionBadge('Connecting...', false);
    renderAll();
    handleOnlineSocket();
  }

  function setupBeforeUnload() {
    window.addEventListener('beforeunload', () => {
      if (state.mode === 'online' && state.socket) {
        state.socket.emit('leaveRoom', { roomCode: state.roomCode });
      }
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth >= 1120) {
        setChatCollapsed(false);
      } else {
        renderChatVisibility();
      }
    });
  }

  function init() {
    setSoundButtonLabel();
    updateRoomBadge();
    wireActions();
    setupBeforeUnload();

    if (state.mode === 'ai') {
      initializeAIMode();
      return;
    }

    initializeOnlineMode();
  }

  init();
})(window);

