(function attachSound(globalObj) {
  const SOUND_FILES = {
    click: '/sounds/button-click.wav',
    start: '/sounds/game-start.wav',
    move: '/sounds/move-placed.wav',
    win: '/sounds/win.wav',
    lose: '/sounds/lose.wav',
    draw: '/sounds/draw.wav',
    notify: '/sounds/notify.wav',
  };

  class SoundManager {
    constructor() {
      const settings = globalObj.TTTStorage?.getSettings?.() || { sounds: true };
      this.enabled = settings.sounds !== false;
      this.channels = new Map();
      this.lastPlayed = new Map();
      this.ready = false;

      this.unlockAudio = this.unlockAudio.bind(this);
      window.addEventListener('pointerdown', this.unlockAudio, { once: true });
      window.addEventListener('touchstart', this.unlockAudio, { once: true });
    }

    unlockAudio() {
      this.ready = true;
      Object.keys(SOUND_FILES).forEach((key) => {
        this.getChannel(key);
      });
    }

    getChannel(name) {
      if (!this.channels.has(name)) {
        const source = SOUND_FILES[name];
        const pool = [];
        for (let i = 0; i < 3; i += 1) {
          const audio = new Audio(source);
          audio.preload = 'auto';
          audio.volume = 0.6;
          pool.push(audio);
        }
        this.channels.set(name, pool);
      }
      return this.channels.get(name);
    }

    pickAudio(pool) {
      for (let i = 0; i < pool.length; i += 1) {
        if (pool[i].paused || pool[i].ended) {
          return pool[i];
        }
      }
      return pool[0];
    }

    play(name, options = {}) {
      if (!this.enabled || !this.ready) return;
      const now = performance.now();
      const cooldownMs = options.cooldownMs ?? 60;
      const last = this.lastPlayed.get(name) || 0;
      if (now - last < cooldownMs) return;
      this.lastPlayed.set(name, now);

      const pool = this.getChannel(name);
      if (!pool) return;
      const audio = this.pickAudio(pool);
      audio.volume = options.volume ?? 0.65;
      audio.currentTime = 0;
      audio.play().catch(() => {
        // browser blocked autoplay; ignored
      });
    }

    setEnabled(enabled) {
      this.enabled = Boolean(enabled);
      globalObj.TTTStorage?.saveSettings?.({ sounds: this.enabled });
    }

    toggle() {
      this.setEnabled(!this.enabled);
      return this.enabled;
    }
  }

  globalObj.TTTSound = new SoundManager();
})(window);
