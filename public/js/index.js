(function landingPage(globalObj) {
  const avatarOptions = Array.from(document.querySelectorAll('.avatar-option'));
  const usernameInput = document.querySelector('#usernameInput');
  const gridSizeSelect = document.querySelector('#gridSizeSelect');
  const aiDifficultySelect = document.querySelector('#aiDifficultySelect');
  const roomCodeInput = document.querySelector('#roomCodeInput');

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
  const toastRoot = document.querySelector('#toastRoot');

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

  function getSelectedAvatar() {
    const active = avatarOptions.find((btn) => btn.classList.contains('active'));
    return active?.getAttribute('data-avatar') || '??';
  }

  function setSelectedAvatar(avatar) {
    avatarOptions.forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-avatar') === avatar);
    });
  }

  async function persistProfile() {
    const profile = globalObj.TTTStorage.saveProfile({
      username: usernameInput.value,
      avatar: getSelectedAvatar(),
    });

    usernameInput.value = profile.username;
    setSelectedAvatar(profile.avatar);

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

  async function createOnlineGame() {
    globalObj.TTTSound.play('click');
    const profile = await persistProfile();
    globalObj.TTTStorage.clearSession();

    navigateToGame({
      mode: 'online',
      action: 'create',
      grid: gridSizeSelect.value,
      username: profile.username,
      avatar: profile.avatar,
    });
  }

  async function joinOnlineGame() {
    globalObj.TTTSound.play('click');
    const code = String(roomCodeInput.value || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      showToast('Enter a valid 6-character room code.');
      roomCodeInput.focus();
      return;
    }

    const profile = await persistProfile();
    globalObj.TTTStorage.clearSession();

    navigateToGame({
      mode: 'online',
      action: 'join',
      room: code,
      username: profile.username,
      avatar: profile.avatar,
    });
  }

  async function playWithAI() {
    globalObj.TTTSound.play('click');
    const profile = await persistProfile();

    navigateToGame({
      mode: 'ai',
      grid: gridSizeSelect.value,
      difficulty: aiDifficultySelect.value,
      username: profile.username,
      avatar: profile.avatar,
    });
  }

  function wireProfile() {
    const profile = globalObj.TTTStorage.getProfile();
    usernameInput.value = profile.username;
    setSelectedAvatar(profile.avatar);

    avatarOptions.forEach((btn) => {
      btn.addEventListener('click', () => {
        setSelectedAvatar(btn.getAttribute('data-avatar'));
        globalObj.TTTSound.play('click', { volume: 0.34 });
      });
    });

    usernameInput.addEventListener('blur', () => {
      if (!usernameInput.value.trim()) {
        usernameInput.value = profile.username;
      }
    });

    roomCodeInput.addEventListener('input', () => {
      roomCodeInput.value = roomCodeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    });

    roomCodeInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        joinOnlineGame();
      }
    });
  }

  function wireButtons() {
    createGameButtons.forEach((button) => button?.addEventListener('click', createOnlineGame));
    joinGameButtons.forEach((button) => button?.addEventListener('click', joinOnlineGame));
    aiButtons.forEach((button) => button?.addEventListener('click', playWithAI));

    howToBtn?.addEventListener('click', openHowTo);
    closeHowToBtn?.addEventListener('click', closeHowTo);

    howToModal?.addEventListener('click', (event) => {
      if (event.target === howToModal) {
        closeHowTo();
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
