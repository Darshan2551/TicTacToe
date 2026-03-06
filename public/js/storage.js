(function attachStorage(globalObj) {
  const PROFILE_KEY = 'tictactoe.profile.v1';
  const SESSION_KEY = 'tictactoe.session.v1';
  const SETTINGS_KEY = 'tictactoe.settings.v1';
  const DEFAULT_AVATAR = '\u{1F60E}';

  function safeRead(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (err) {
      return fallback;
    }
  }

  function safeWrite(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      // ignore storage errors on private mode or quota limits
    }
  }

  function defaultProfile() {
    return {
      username: `Player${Math.floor(Math.random() * 900 + 100)}`,
      avatar: DEFAULT_AVATAR,
    };
  }

  const storage = {
    getProfile() {
      return safeRead(PROFILE_KEY, defaultProfile());
    },

    saveProfile(profile) {
      const next = {
        username: String(profile?.username || '').trim().slice(0, 16) || defaultProfile().username,
        avatar: Array.from(String(profile?.avatar || '').trim())[0] || DEFAULT_AVATAR,
      };
      safeWrite(PROFILE_KEY, next);
      return next;
    },

    getSession() {
      return safeRead(SESSION_KEY, null);
    },

    saveSession(session) {
      safeWrite(SESSION_KEY, session);
      return session;
    },

    clearSession() {
      try {
        localStorage.removeItem(SESSION_KEY);
      } catch (err) {
        // ignore
      }
    },

    getSettings() {
      return safeRead(SETTINGS_KEY, {
        sounds: true,
      });
    },

    saveSettings(settings) {
      const current = storage.getSettings();
      const next = {
        ...current,
        ...settings,
      };
      safeWrite(SETTINGS_KEY, next);
      return next;
    },
  };

  globalObj.TTTStorage = storage;
})(window);

