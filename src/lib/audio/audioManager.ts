import type { Howl } from "howler";
import { MUSIC, SFX, type MusicId, type SfxDef, type SfxId } from "./sounds";

/**
 * Client-only audio manager singleton.
 *
 * Howler is loaded lazily inside `init()` (called from an effect) so server
 * rendering and node tests never touch `window`/`Audio`/`Howl`. All methods
 * are safe no-ops before init/unlock; missing files warn once and stay
 * silent.
 */

export type AudioSettings = {
  muted: boolean;
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
};

const STORAGE_KEY = "dutchcall:audio";
const CROSSFADE_MS = 1000;
export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  muted: false,
  musicVolume: 0.7,
  sfxVolume: 0.8,
};

type Listener = () => void;
type HowlerModule = typeof import("howler");
type CurrentMusic = {
  id: MusicId;
  howl: Howl;
  soundId: number;
  /** Last target gain we applied, so fades start from the right level. */
  gain: number;
};

type SfxWindow = {
  /** Wait before starting, in ms from now. */
  delayMs: number;
  /** Total time from sound start to forced stop, in ms. */
  durationMs: number;
};

/**
 * Playback rate that makes a clip of `nativeDurationMs` fill `targetDurationMs`.
 * Returns null when either duration is unusable (zero/negative/non-finite).
 */
export function sfxPlaybackRate(
  nativeDurationMs: number,
  targetDurationMs: number,
): number | null {
  if (
    !Number.isFinite(nativeDurationMs) ||
    nativeDurationMs <= 0 ||
    !Number.isFinite(targetDurationMs) ||
    targetDurationMs <= 0
  ) {
    return null;
  }
  return nativeDurationMs / targetDurationMs;
}

class AudioManager {
  private settings: AudioSettings = DEFAULT_AUDIO_SETTINGS;
  private listeners = new Set<Listener>();
  private sfx = new Map<SfxId, Howl>();
  private music = new Map<MusicId, Howl>();
  private lastPlayed = new Map<SfxId, number>();
  private warned = new Set<string>();
  private current: CurrentMusic | null = null;
  private wantedMusic: MusicId | null = null;
  private initialized = false;
  private unlocked = false;
  private pausedByVisibility = false;
  private howlerModule: HowlerModule | null = null;
  private HowlCtor: HowlerModule["Howl"] | null = null;

  /* ---------- store API (for useSyncExternalStore) ---------- */
  subscribe = (listener: Listener) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getSettings = () => this.settings;
  getServerSettings = () => DEFAULT_AUDIO_SETTINGS;
  private emit() {
    for (const listener of this.listeners) listener();
  }

  /* ---------- lifecycle ---------- */
  init() {
    if (this.initialized || typeof window === "undefined") return;
    this.initialized = true;
    this.settings = this.load();
    this.emit();
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    void this.loadHowler();
  }

  private async loadHowler() {
    try {
      const imported = (await import("howler")) as HowlerModule & {
        default?: HowlerModule;
      };
      const lib = imported.Howl ? imported : (imported.default ?? imported);
      this.howlerModule = lib;
      this.HowlCtor = lib.Howl;
      lib.Howler.mute(this.settings.muted);

      for (const id of Object.keys(SFX) as SfxId[]) {
        const def = SFX[id];
        const howl = this.createHowl(def.src, false);
        if (howl) this.sfx.set(id, howl);
      }

      if (this.unlocked) {
        const ctx = lib.Howler.ctx;
        if (ctx && ctx.state === "suspended") void ctx.resume();
        if (this.wantedMusic) this.startMusic(this.wantedMusic);
      }
    } catch (error) {
      this.warnOnce("howler", "[audio] could not load howler", error);
    }
  }

  /** Call on the first user interaction. Idempotent. */
  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    if (typeof window === "undefined") return;
    const lib = this.howlerModule;
    if (!lib) return; // loadHowler resumes / starts wanted music when ready
    const ctx = lib.Howler.ctx;
    if (ctx && ctx.state === "suspended") void ctx.resume();
    if (this.wantedMusic) this.startMusic(this.wantedMusic);
  }

  /* ---------- SFX ---------- */
  playSfx = (id: SfxId) => {
    if (!this.initialized || !this.unlocked || this.settings.muted) return;
    if (!this.howlerModule) return;
    const def: SfxDef = SFX[id];
    const howl = this.sfx.get(id);
    if (!howl || howl.state() !== "loaded") return;

    const now = performance.now();
    const last = this.lastPlayed.get(id);
    if (def.minIntervalMs && last !== undefined && now - last < def.minIntervalMs) {
      return;
    }
    this.lastPlayed.set(id, now);

    const soundId = howl.play();
    if (typeof soundId !== "number") return;
    howl.volume((def.volume ?? 1) * this.settings.sfxVolume, soundId);
    if (def.rateVariance) {
      howl.rate(1 + (Math.random() * 2 - 1) * def.rateVariance, soundId);
    }
  };

  /**
   * Play an SFX across a fixed window, stretching/compressing it with Howler's
   * `rate()` so it starts at `delayMs` and finishes at the window's end.
   * Returns an idempotent cancel/stop callback for unmounts and aborted deals.
   */
  playSfxWindow = (id: SfxId, timing: SfxWindow): (() => void) => {
    if (typeof window === "undefined") return () => {};
    let cancelled = false;
    let playingHowl: Howl | null = null;
    let soundId: number | null = null;
    let stopTimer: number | null = null;
    const delayMs = Math.max(0, timing.delayMs);
    const endAt = performance.now() + delayMs + Math.max(0, timing.durationMs);

    const startTimer = window.setTimeout(() => {
      if (
        cancelled ||
        !this.initialized ||
        !this.unlocked ||
        this.settings.muted ||
        !this.howlerModule
      ) {
        return;
      }
      const def: SfxDef = SFX[id];
      const howl = this.sfx.get(id);
      const remainingMs = endAt - performance.now();
      if (!howl || howl.state() !== "loaded" || remainingMs <= 0) return;

      const started = howl.play();
      if (typeof started !== "number") return;
      playingHowl = howl;
      soundId = started;
      howl.volume((def.volume ?? 1) * this.settings.sfxVolume, started);

      const rate = sfxPlaybackRate(howl.duration() * 1000, remainingMs);
      if (rate !== null) howl.rate(rate, started);

      // The rate should exhaust the clip at the deadline; this hard stop
      // guards against codec/timer drift so the sound never tails past it.
      stopTimer = window.setTimeout(() => {
        stopTimer = null;
        if (playingHowl && soundId !== null) {
          playingHowl.stop(soundId);
        }
        playingHowl = null;
        soundId = null;
      }, remainingMs);
    }, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
      if (stopTimer !== null) window.clearTimeout(stopTimer);
      stopTimer = null;
      if (playingHowl && soundId !== null) playingHowl.stop(soundId);
      playingHowl = null;
      soundId = null;
    };
  };

  /* ---------- Music ---------- */
  playMusic = (id: MusicId) => {
    this.wantedMusic = id; // remembered even if we cannot start yet
    if (!this.initialized || !this.unlocked || !this.howlerModule) return;
    if (this.current?.id === id) return; // idempotent (StrictMode safe)
    this.startMusic(id);
  };

  private startMusic(id: MusicId) {
    if (!this.howlerModule) return;
    if (this.current?.id === id) return;
    const howl = this.getMusicHowl(id);
    if (!howl || howl.state() === "unloaded") return;

    const prev = this.current;
    if (howl.playing()) howl.stop(); // stale fading-out instance of same track

    const target = this.musicTargetVolume(id);
    howl.volume(0);
    const soundId = howl.play();
    if (typeof soundId !== "number") return;
    howl.volume(0, soundId);
    howl.fade(0, target, CROSSFADE_MS, soundId);
    this.current = { id, howl, soundId, gain: target };
    this.pausedByVisibility = false;

    if (prev) {
      prev.howl.fade(prev.gain, 0, CROSSFADE_MS, prev.soundId);
      window.setTimeout(() => {
        if (this.current?.id !== prev.id) prev.howl.stop(prev.soundId);
      }, CROSSFADE_MS + 50);
    }
  }

  stopMusic = (fadeMs = 800) => {
    this.wantedMusic = null;
    const cur = this.current;
    if (!cur) return;
    this.current = null;
    cur.howl.fade(cur.gain, 0, fadeMs, cur.soundId);
    window.setTimeout(() => {
      if (this.current?.id !== cur.id) cur.howl.stop(cur.soundId);
    }, fadeMs + 50);
  };

  /* ---------- Settings ---------- */
  setMuted = (muted: boolean) => this.update({ muted });
  toggleMute = () => this.update({ muted: !this.settings.muted });
  setMusicVolume = (value: number) =>
    this.update({ musicVolume: clamp01(value) });
  setSfxVolume = (value: number) => this.update({ sfxVolume: clamp01(value) });

  private update(patch: Partial<AudioSettings>) {
    this.settings = { ...this.settings, ...patch };
    if (typeof window !== "undefined") {
      this.howlerModule?.Howler.mute(this.settings.muted);
      if (this.current) {
        const target = this.musicTargetVolume(this.current.id);
        this.current.howl.volume(target, this.current.soundId);
        this.current.gain = target;
      }
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
      } catch {
        /* storage unavailable (private mode, etc.): ignore */
      }
    }
    this.emit();
  }

  private load(): AudioSettings {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return DEFAULT_AUDIO_SETTINGS;
      return normaliseSettings(JSON.parse(raw) as unknown);
    } catch {
      return DEFAULT_AUDIO_SETTINGS;
    }
  }

  /* ---------- internals ---------- */
  private musicTargetVolume(id: MusicId) {
    return (MUSIC[id].volume ?? 1) * this.settings.musicVolume;
  }

  private getMusicHowl(id: MusicId): Howl | null {
    const cached = this.music.get(id);
    if (cached) return cached;
    const howl = this.createHowl(MUSIC[id].src, true);
    if (!howl) return null;
    this.music.set(id, howl);
    return howl;
  }

  private createHowl(src: string, loop: boolean): Howl | null {
    const Ctor = this.HowlCtor;
    if (!Ctor) return null;
    return new Ctor({
      src: [src],
      loop,
      preload: true,
      // Web Audio gives seamless loops. If very large music files are added
      // later (>10 MB), switch music to `html5: true` streaming.
      html5: false,
      onloaderror: (_id, error) =>
        this.warnOnce(src, `[audio] could not load ${src}`, error),
      onplayerror: function (this: Howl) {
        // Audio was locked at play time: retry once Howler unlocks.
        this.once("unlock", () => {
          this.play();
        });
      },
    });
  }

  private warnOnce(key: string, message: string, detail?: unknown) {
    if (this.warned.has(key)) return;
    this.warned.add(key);
    console.warn(message, detail);
  }

  private onVisibilityChange = () => {
    const cur = this.current;
    if (!cur) return;
    if (document.hidden) {
      if (cur.howl.playing(cur.soundId)) {
        cur.howl.pause(cur.soundId);
        this.pausedByVisibility = true;
      }
    } else if (this.pausedByVisibility) {
      cur.howl.play(cur.soundId);
      this.pausedByVisibility = false;
    }
  };
}

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

export function normaliseSettings(value: unknown): AudioSettings {
  if (!value || typeof value !== "object") return DEFAULT_AUDIO_SETTINGS;
  const parsed = value as Partial<AudioSettings>;
  return {
    muted:
      typeof parsed.muted === "boolean"
        ? parsed.muted
        : DEFAULT_AUDIO_SETTINGS.muted,
    musicVolume: clamp01(
      typeof parsed.musicVolume === "number"
        ? parsed.musicVolume
        : DEFAULT_AUDIO_SETTINGS.musicVolume,
    ),
    sfxVolume: clamp01(
      typeof parsed.sfxVolume === "number"
        ? parsed.sfxVolume
        : DEFAULT_AUDIO_SETTINGS.sfxVolume,
    ),
  };
}

// Survive hot module reload in dev: one manager per page, not one per reload.
const g = globalThis as unknown as {
  __dutchCallAudioManager?: AudioManager;
};
export const audioManager =
  (g.__dutchCallAudioManager ??= new AudioManager());
