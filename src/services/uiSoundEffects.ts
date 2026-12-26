export type UiSoundType =
  | 'click'
  | 'navigation'
  | 'success'
  | 'error'
  | 'toggle'
  | 'notification';

export interface UiSoundSettings {
  enabled: boolean;
  volume: number; // 0 to 1
}

const STORAGE_KEY = 'hv_ui_sfx_settings_v1';
const SINGLETON_KEY = '__hacktivatorsUiSfxManager';
const DEFAULT_SETTINGS: UiSoundSettings = {
  enabled: true,
  volume: 0.45,
};

const COOLDOWN_MS: Record<UiSoundType, number> = {
  click: 65,
  navigation: 120,
  toggle: 85,
  success: 180,
  error: 180,
  notification: 320,
};

const MASTER_GAIN_SCALE = 0.24;

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SETTINGS.volume;
  return Math.min(1, Math.max(0, Math.round(value * 100) / 100));
}

function loadSettings(): UiSoundSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_SETTINGS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<UiSoundSettings>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_SETTINGS.enabled,
      volume: typeof parsed.volume === 'number' ? clampVolume(parsed.volume) : DEFAULT_SETTINGS.volume,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(settings: UiSoundSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

type AudioContextCtor = typeof AudioContext;

function getAudioContextConstructor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext || win.webkitAudioContext || null;
}

class UiSoundEffectsManager {
  private ctx: AudioContext | null = null;
  private settings: UiSoundSettings = loadSettings();
  private initialized = false;
  private userHasInteracted = false;
  private readonly lastPlayedAt = new Map<UiSoundType, number>();
  private readonly activeGains = new Set<GainNode>();
  private readonly listeners = new Set<(settings: UiSoundSettings) => void>();

  private readonly handleDocumentClick = (event: MouseEvent) => {
    this.userHasInteracted = true;
    const target = event.target as HTMLElement | null;
    if (!target || typeof target.closest !== 'function') return;

    const interactive = target.closest('button, a, [role="button"], input[type="checkbox"], [role="switch"]') as HTMLElement | null;
    if (!interactive) return;

    if (
      interactive.hasAttribute('disabled') ||
      interactive.getAttribute('aria-disabled') === 'true' ||
      interactive.dataset.sfx === 'ignore'
    ) {
      return;
    }

    if (interactive.dataset.sfx === 'toggle') {
      return;
    }

    if (interactive.classList.contains('hv-nav-card')) {
      return;
    }

    if (
      interactive instanceof HTMLInputElement &&
      interactive.type === 'checkbox'
    ) {
      this.play('toggle', { toggleOn: interactive.checked });
      return;
    }

    if (interactive.getAttribute('role') === 'switch') {
      const checked = interactive.getAttribute('aria-checked') === 'true';
      this.play('toggle', { toggleOn: !checked });
      return;
    }

    this.play('click');
  };

  private readonly handleInvalid = () => {
    if (!this.userHasInteracted) return;
    this.play('error');
  };

  private readonly handleKeyInteraction = (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      this.userHasInteracted = true;
    }
  };

  public init(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (this.initialized) return;
    this.initialized = true;
    this.settings = loadSettings();

    document.addEventListener('click', this.handleDocumentClick, { capture: true, passive: true });
    document.addEventListener('invalid', this.handleInvalid, { capture: true, passive: true });
    document.addEventListener('keydown', this.handleKeyInteraction, { capture: true, passive: true });
  }

  public getSettings(): UiSoundSettings {
    return { ...this.settings };
  }

  public subscribe(listener: (settings: UiSoundSettings) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public setEnabled(enabled: boolean, options?: { silent?: boolean }): void {
    const nextEnabled = Boolean(enabled);
    const changed = this.settings.enabled !== nextEnabled;
    this.settings = { ...this.settings, enabled: nextEnabled };
    saveSettings(this.settings);
    if (changed) {
      this.emit();
    }
    if (!options?.silent && nextEnabled && this.settings.volume > 0) {
      this.userHasInteracted = true;
      this.play('toggle', { toggleOn: true, bypassUserCheck: true });
    }
  }

  public toggleEnabled(): boolean {
    const next = !this.settings.enabled;
    this.setEnabled(next);
    return next;
  }

  public setVolume(volume: number, options?: { preview?: boolean }): void {
    const nextVolume = clampVolume(volume);
    const changed = this.settings.volume !== nextVolume;
    this.settings = { ...this.settings, volume: nextVolume };
    saveSettings(this.settings);
    if (changed) {
      this.emit();
    }
    if (options?.preview && this.settings.enabled && nextVolume > 0) {
      this.userHasInteracted = true;
      this.play('click', { bypassUserCheck: true });
    }
  }

  public play(
    type: UiSoundType,
    options?: { toggleOn?: boolean; bypassUserCheck?: boolean }
  ): boolean {
    if (typeof window === 'undefined') return false;
    if (!this.settings.enabled || this.settings.volume <= 0) return false;

    // Never auto-play sounds on initial page load before any real user interaction
    if (!this.userHasInteracted && !options?.bypassUserCheck) {
      return false;
    }

    const nowMs = Date.now();
    const last = this.lastPlayedAt.get(type) ?? 0;
    if (nowMs - last < COOLDOWN_MS[type]) {
      return false;
    }

    const ctx = this.ensureContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    this.lastPlayedAt.set(type, nowMs);

    // Prevent harsh overlapping layers on rapid interactions
    this.fadeOutActiveGains(ctx, 0.015);

    const level = this.settings.volume * MASTER_GAIN_SCALE;
    const t0 = ctx.currentTime + 0.002;

    switch (type) {
      case 'click':
        this.playClick(ctx, t0, level);
        break;
      case 'navigation':
        this.playNavigation(ctx, t0, level);
        break;
      case 'toggle':
        this.playToggle(ctx, t0, level, options?.toggleOn !== false);
        break;
      case 'success':
        this.playSuccess(ctx, t0, level);
        break;
      case 'error':
        this.playError(ctx, t0, level);
        break;
      case 'notification':
        this.playNotification(ctx, t0, level);
        break;
    }

    return true;
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx && this.ctx.state !== 'closed') {
      return this.ctx;
    }
    const Ctor = getAudioContextConstructor();
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private emit(): void {
    const snap = this.getSettings();
    for (const listener of this.listeners) {
      try {
        listener(snap);
      } catch {
        // Ignore subscriber errors
      }
    }
  }

  private fadeOutActiveGains(ctx: AudioContext, fadeSec: number): void {
    const now = ctx.currentTime;
    for (const gain of Array.from(this.activeGains)) {
      try {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
      } catch {
        // Ignore finished nodes
      }
    }
    this.activeGains.clear();
  }

  private scheduleTone(
    ctx: AudioContext,
    params: {
      type: OscillatorType;
      startTime: number;
      duration: number;
      freqStart: number;
      freqEnd?: number;
      peakGain: number;
      attack?: number;
    }
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const attack = params.attack ?? 0.006;
    const endTime = params.startTime + params.duration;

    osc.type = params.type;
    osc.frequency.setValueAtTime(params.freqStart, params.startTime);
    if (typeof params.freqEnd === 'number') {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, params.freqEnd), endTime);
    }

    gain.gain.setValueAtTime(0.0001, params.startTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, params.peakGain), params.startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, endTime);

    osc.connect(gain);
    gain.connect(ctx.destination);

    this.activeGains.add(gain);
    osc.onended = () => {
      this.activeGains.delete(gain);
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // Already disconnected
      }
    };

    osc.start(params.startTime);
    osc.stop(endTime + 0.01);
  }

  private playClick(ctx: AudioContext, t0: number, level: number): void {
    this.scheduleTone(ctx, {
      type: 'sine',
      startTime: t0,
      duration: 0.042,
      freqStart: 540,
      freqEnd: 260,
      peakGain: level * 0.55,
      attack: 0.004,
    });
  }

  private playNavigation(ctx: AudioContext, t0: number, level: number): void {
    this.scheduleTone(ctx, {
      type: 'sine',
      startTime: t0,
      duration: 0.095,
      freqStart: 350,
      freqEnd: 510,
      peakGain: level * 0.45,
      attack: 0.008,
    });
  }

  private playToggle(ctx: AudioContext, t0: number, level: number, toggleOn: boolean): void {
    if (toggleOn) {
      this.scheduleTone(ctx, {
        type: 'sine',
        startTime: t0,
        duration: 0.048,
        freqStart: 420,
        freqEnd: 610,
        peakGain: level * 0.48,
        attack: 0.005,
      });
    } else {
      this.scheduleTone(ctx, {
        type: 'sine',
        startTime: t0,
        duration: 0.052,
        freqStart: 520,
        freqEnd: 330,
        peakGain: level * 0.42,
        attack: 0.005,
      });
    }
  }

  private playSuccess(ctx: AudioContext, t0: number, level: number): void {
    this.scheduleTone(ctx, {
      type: 'sine',
      startTime: t0,
      duration: 0.11,
      freqStart: 523.25,
      peakGain: level * 0.5,
      attack: 0.008,
    });
    this.scheduleTone(ctx, {
      type: 'sine',
      startTime: t0 + 0.075,
      duration: 0.16,
      freqStart: 659.25,
      peakGain: level * 0.55,
      attack: 0.008,
    });
    this.scheduleTone(ctx, {
      type: 'triangle',
      startTime: t0 + 0.135,
      duration: 0.18,
      freqStart: 783.99,
      peakGain: level * 0.3,
      attack: 0.01,
    });
  }

  private playError(ctx: AudioContext, t0: number, level: number): void {
    this.scheduleTone(ctx, {
      type: 'triangle',
      startTime: t0,
      duration: 0.09,
      freqStart: 280,
      freqEnd: 245,
      peakGain: level * 0.48,
      attack: 0.007,
    });
    this.scheduleTone(ctx, {
      type: 'triangle',
      startTime: t0 + 0.095,
      duration: 0.13,
      freqStart: 225,
      freqEnd: 175,
      peakGain: level * 0.42,
      attack: 0.007,
    });
  }

  private playNotification(ctx: AudioContext, t0: number, level: number): void {
    this.scheduleTone(ctx, {
      type: 'sine',
      startTime: t0,
      duration: 0.18,
      freqStart: 880,
      peakGain: level * 0.38,
      attack: 0.006,
    });
    this.scheduleTone(ctx, {
      type: 'sine',
      startTime: t0 + 0.06,
      duration: 0.22,
      freqStart: 1318.5,
      peakGain: level * 0.24,
      attack: 0.008,
    });
  }
}

function getSingleton(): UiSoundEffectsManager {
  const g = globalThis as unknown as Record<string, unknown>;
  if (g[SINGLETON_KEY] instanceof UiSoundEffectsManager) {
    return g[SINGLETON_KEY] as UiSoundEffectsManager;
  }
  const instance = new UiSoundEffectsManager();
  g[SINGLETON_KEY] = instance;
  return instance;
}

export const uiSounds = getSingleton();
