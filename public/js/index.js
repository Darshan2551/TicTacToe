(function landingPage(globalObj) {
  const DEFAULT_AVATAR = '\u{1F60E}';

  const usernameInput = document.querySelector('#usernameInput');
  const gridSizeSelect = document.querySelector('#gridSizeSelect');
  const aiDifficultySelect = document.querySelector('#aiDifficultySelect');
  const roomCodeInput = document.querySelector('#roomCodeInput');
  const mainAvatarOptions = Array.from(document.querySelectorAll('#avatarPicker .avatar-option'));

  const createGameButtons = [
    document.querySelector('#createGameBtn'),
    document.querySelector('#createGameAltBtn'),
  ];

  const joinGameButtons = [
    document.querySelector('#joinGameBtn'),
    document.querySelector('#joinGameAltBtn'),
    document.querySelector('#joinRoomDirectBtn'),
  ];

  const aiButtons = [
    document.querySelector('#aiGameBtn'),
    document.querySelector('#aiGameAltBtn'),
  ];

  const howToBtn = document.querySelector('#howToBtn');
  const howToModal = document.querySelector('#howToModal');
  const closeHowToBtn = document.querySelector('#closeHowToBtn');

  const setupModal = document.querySelector('#setupModal');
  const setupModalTitle = document.querySelector('#setupModalTitle');
  const setupModalHint = document.querySelector('#setupModalHint');
  const setupUsernameInput = document.querySelector('#setupUsernameInput');
  const setupRoomCodeInput = document.querySelector('#setupRoomCodeInput');
  const setupGridSizeSelect = document.querySelector('#setupGridSizeSelect');
  const setupDifficultySelect = document.querySelector('#setupDifficultySelect');
  const setupRoomCodeField = document.querySelector('#setupRoomCodeField');
  const setupGridField = document.querySelector('#setupGridField');
  const setupDifficultyField = document.querySelector('#setupDifficultyField');
  const setupAvatarOptions = Array.from(document.querySelectorAll('#setupAvatarPicker .avatar-option'));
  const setupCancelBtn = document.querySelector('#setupCancelBtn');
  const setupConfirmBtn = document.querySelector('#setupConfirmBtn');

  const toastRoot = document.querySelector('#toastRoot');

  const setupState = {
    mode: 'create',
  };

  function showToast(message, timeout = 2800) {
    if (!toastRoot) return;
    const item = document.createElement('div');
    item.className = 'toast-item';
    item.textContent = message;
    toastRoot.appendChild(item);
    setTimeout(() => {
      item.remove();
    }, timeout);
  }

  function normalizeRoomCode(value) {
    return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  }

  function normalizeAvatar(value) {
    return Array.from(String(value || '').trim())[0] || DEFAULT_AVATAR;
  }

  function getSelectedAvatar(options) {
    const active = options.find((btn) => btn.classList.contains('active'));
    return normalizeAvatar(active?.getAttribute('data-avatar'));
  }

  function setSelectedAvatar(options, avatar) {
    const normalizedAvatar = normalizeAvatar(avatar);
    let matched = false;

    options.forEach((btn) => {
      const isActive = btn.getAttribute('data-avatar') === normalizedAvatar;
      btn.classList.toggle('active', isActive);
      if (isActive) {
        matched = true;
      }
    });

    if (!matched && options.length) {
      options[0].classList.add('active');
    }
  }

  async function persistProfile(profileLike) {
    const profile = globalObj.TTTStorage.saveProfile({
      username: profileLike?.username,
      avatar: normalizeAvatar(profileLike?.avatar),
    });

    try {
      await globalObj.TTTApi.saveProfile(profile);
    } catch (err) {
      // profile will still exist locally even if API call fails.
    }

    return profile;
  }

  function openHowTo() {
    howToModal.classList.add('active');
  }

  function closeHowTo() {
    howToModal.classList.remove('active');
  }

  function navigateToGame(params) {
    const search = new URLSearchParams(params);
    globalObj.TTTNavigation.navigate(`/game?${search.toString()}`);
  }

  function setupModePresentation(mode) {
    setupState.mode = mode;
    const isCreate = mode === 'create';
    const isJoin = mode === 'join';
    const isAI = mode === 'ai';

    setupRoomCodeField.classList.toggle('hidden', !isJoin);
    setupGridField.classList.toggle('hidden', isJoin);
    setupDifficultyField.classList.toggle('hidden', !isAI);

    if (isCreate) {
      setupModalTitle.textContent = 'Create Online Game';
      setupModalHint.textContent = 'Pick profile + board size, then generate a room code to share.';
      setupConfirmBtn.textContent = 'Create Room';
      return;
    }

    if (isJoin) {
      setupModalTitle.textContent = 'Join Existing Room';
      setupModalHint.textContent = 'Enter room code and profile to join instantly.';
      setupConfirmBtn.textContent = 'Join Room';
      return;
    }

    setupModalTitle.textContent = 'Play With AI';
    setupModalHint.textContent = 'Choose board size and AI difficulty before entering the arena.';
    setupConfirmBtn.textContent = 'Start AI Match';
  }

  function syncSetupFromMain() {
    setupUsernameInput.value = String(usernameInput.value || '').trim();
    setupRoomCodeInput.value = normalizeRoomCode(roomCodeInput.value);
    setupGridSizeSelect.value = String(gridSizeSelect.value || '3');
    setupDifficultySelect.value = String(aiDifficultySelect.value || 'medium');
    setSelectedAvatar(setupAvatarOptions, getSelectedAvatar(mainAvatarOptions));
  }

  function syncMainFromSetup(profile) {
    usernameInput.value = profile.username;
    setSelectedAvatar(mainAvatarOptions, profile.avatar);
    roomCodeInput.value = normalizeRoomCode(setupRoomCodeInput.value);
    gridSizeSelect.value = String(setupGridSizeSelect.value || '3');
    aiDifficultySelect.value = String(setupDifficultySelect.value || 'medium');
  }

  function openSetup(mode) {
    globalObj.TTTSound.play('click');
    setupModePresentation(mode);
    syncSetupFromMain();
    setupModal.classList.add('active');

    if (mode === 'join') {
      setupRoomCodeInput.focus();
      setupRoomCodeInput.select();
      return;
    }

    setupUsernameInput.focus();
    setupUsernameInput.select();
  }

  function closeSetup() {
    setupModal.classList.remove('active');
  }

  async function confirmSetup() {
    const mode = setupState.mode;
    const profile = await persistProfile({
      username: setupUsernameInput.value,
      avatar: getSelectedAvatar(setupAvatarOptions),
    });

    syncMainFromSetup(profile);

    if (mode === 'create') {
      globalObj.TTTStorage.clearSession();
      closeSetup();
      navigateToGame({
        mode: 'online',
        action: 'create',
        grid: setupGridSizeSelect.value,
        username: profile.username,
        avatar: profile.avatar,
      });
      return;
    }

    if (mode === 'join') {
      const code = normalizeRoomCode(setupRoomCodeInput.value);
      if (!/^[A-Z0-9]{6}$/.test(code)) {
        showToast('Enter a valid 6-character room code.');
        setupRoomCodeInput.focus();
        return;
      }

      globalObj.TTTStorage.clearSession();
      closeSetup();
      navigateToGame({
        mode: 'online',
        action: 'join',
        room: code,
        username: profile.username,
        avatar: profile.avatar,
      });
      return;
    }

    closeSetup();
    navigateToGame({
      mode: 'ai',
      grid: setupGridSizeSelect.value,
      difficulty: setupDifficultySelect.value,
      username: profile.username,
      avatar: profile.avatar,
    });
  }

  function wireProfile() {
    const profile = globalObj.TTTStorage.getProfile();
    usernameInput.value = profile.username;
    setSelectedAvatar(mainAvatarOptions, profile.avatar);
    setSelectedAvatar(setupAvatarOptions, profile.avatar);

    mainAvatarOptions.forEach((btn) => {
      btn.addEventListener('click', () => {
        const avatar = btn.getAttribute('data-avatar');
        setSelectedAvatar(mainAvatarOptions, avatar);
        setSelectedAvatar(setupAvatarOptions, avatar);
        globalObj.TTTSound.play('click', { volume: 0.34 });
      });
    });

    setupAvatarOptions.forEach((btn) => {
      btn.addEventListener('click', () => {
        const avatar = btn.getAttribute('data-avatar');
        setSelectedAvatar(setupAvatarOptions, avatar);
        setSelectedAvatar(mainAvatarOptions, avatar);
        globalObj.TTTSound.play('click', { volume: 0.34 });
      });
    });

    usernameInput.addEventListener('blur', () => {
      if (!usernameInput.value.trim()) {
        usernameInput.value = profile.username;
      }
    });

    roomCodeInput.addEventListener('input', () => {
      roomCodeInput.value = normalizeRoomCode(roomCodeInput.value);
    });

    setupRoomCodeInput.addEventListener('input', () => {
      setupRoomCodeInput.value = normalizeRoomCode(setupRoomCodeInput.value);
    });

    roomCodeInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        openSetup('join');
      }
    });

    setupRoomCodeInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        confirmSetup();
      }
    });
  }

  function wireButtons() {
    createGameButtons.forEach((button) => button?.addEventListener('click', () => openSetup('create')));
    joinGameButtons.forEach((button) => button?.addEventListener('click', () => openSetup('join')));
    aiButtons.forEach((button) => button?.addEventListener('click', () => openSetup('ai')));

    setupCancelBtn?.addEventListener('click', closeSetup);
    setupConfirmBtn?.addEventListener('click', () => {
      confirmSetup().catch((err) => {
        showToast(err.message || 'Could not continue.');
      });
    });

    setupModal?.addEventListener('click', (event) => {
      if (event.target === setupModal) {
        closeSetup();
      }
    });

    howToBtn?.addEventListener('click', openHowTo);
    closeHowToBtn?.addEventListener('click', closeHowTo);

    howToModal?.addEventListener('click', (event) => {
      if (event.target === howToModal) {
        closeHowTo();
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        closeHowTo();
        closeSetup();
      }
    });

    const settings = globalObj.TTTStorage.getSettings();
    if (settings.sounds === false) {
      showToast('Sound is muted. Toggle it in-game.');
    }

    const priorSession = globalObj.TTTStorage.getSession();
    if (priorSession?.roomCode) {
      showToast(`Reconnect available for room ${priorSession.roomCode}.`);
    }
  }

  wireProfile();
  wireButtons();
})(window);
