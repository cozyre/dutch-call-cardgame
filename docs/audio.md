# Audio Implementation Guide (Music + Sound Effects)

Instructions for adding music and sound effects to this **Next.js (App Router) + Tailwind** card game.
Follow this document step by step. Where this guide and the existing project conventions conflict
(folder layout, import aliases, state management), follow the project's conventions and keep the
behavior described here.

---

## 0. Before you write any code

1. List `public/audio/music/` and `public/audio/sfx/` and note the **actual filenames** that exist.
2. If filenames differ from the ones in section 3, **do not rename the user's files**. Update the
   paths in `sounds.ts` instead.
3. Check whether the project uses a `src/` directory, which import alias is configured (`@/`), and
   whether a state manager (Zustand, Redux, Context) already exists. Adapt paths accordingly.
4. Read the game logic first to find where actions happen (draw, play, flip, shuffle, turn change,
   win/lose). Do not change game rules or logic. Only insert audio calls.

---

## 1. Non-negotiable rules

- **Autoplay is blocked by browsers.** Music must not start until the user's first interaction
  (click, tap, or keypress). Request music any time; the manager queues it and starts it after the
  first interaction.
- **Audio is client-only.** Never touch `window`, `document`, `Audio`, or `Howl` during server
  rendering. Create audio objects only inside `init()`, which runs in a `useEffect`.
- **One audio manager (singleton).** No component creates its own `Audio` or `Howl`. Game code calls
  named events such as `playSfx("cardPlay")` and never references file paths.
- **Missing files must not break the game.** Log a single `console.warn` and continue silently.
- **Persist settings** (mute, music volume, SFX volume) in `localStorage`.
- **Never play sounds during render.** Only in event handlers or effects.
- **URLs omit `public/`.** `public/audio/sfx/card-play.mp3` is referenced as `/audio/sfx/card-play.mp3`.

---

## 2. Dependencies

```bash
npm install howler
npm install -D @types/howler
```

No other dependencies are required. The reference implementation below uses React's built-in
`useSyncExternalStore`, so no state library is needed for audio settings.

---

## 3. File structure and expected audio files

```
public/audio/
  music/
    menu.mp3
    game.mp3
  sfx/
    button_click.mp3 # button click sound
    card_shuffle.mp3 # game start animation
    pickup_card_1.mp3 # when draw card from center pile
    pickup_card_2.mp3 # card flips
    card_slide_1.mp3 # other card actions
    reception_bell.mp3 # game starts, dutch call, game over
    bad_beep.mp3 # wrong match / penalty
    high_ding.mp3 # successfull match
    low_ding.mp3 # successfull match

src/
  lib/audio/sounds.ts            # typed catalog: event name -> file + settings
  lib/audio/audioManager.ts      # singleton: loading, playback, crossfade, settings
  hooks/useAudio.ts              # React hooks over the manager
  hooks/useGameSounds.ts         # state-driven sounds (turn start, win/lose, etc.)
  components/audio/AudioProvider.tsx   # init + first-interaction unlock
  components/audio/AudioControls.tsx   # mute button + settings panel
```

Recommended limits: music is MP3 at about 128 kbps and ideally under 5 MB per track. SFX are under 1.5 s
and under 100 KB each. Win/lose jingles can run up to 4 s.

---

## 4. Implementation

### 4.1 `src/lib/audio/sounds.ts`

This is the **only** file that knows about file paths.

```ts
export type MusicDef = {
  src: string;
  /** Base volume 0..1, multiplied by the user's music volume. */
  volume?: number;
};

export type SfxDef = {
  src: string;
  /** Base volume 0..1, multiplied by the user's SFX volume. */
  volume?: number;
  /** Random playback-rate variation, e.g. 0.05 = ±5%. Good for repetitive sounds. */
  rateVariance?: number;
  /** Ignore repeat triggers within this window (ms). Prevents hover spam. */
  minIntervalMs?: number;
};

export const MUSIC = {
  menu: { src: "/audio/music/menu.mp3", volume: 0.6 },
  game: { src: "/audio/music/game.mp3", volume: 0.5 },
} satisfies Record<string, MusicDef>;

export const SFX = {
  buttonClick: { src: "/audio/sfx/button-click.mp3", volume: 0.7 },
  menuOpen:    { src: "/audio/sfx/menu-open.mp3" },
  menuClose:   { src: "/audio/sfx/menu-close.mp3" },
  cardHover:   { src: "/audio/sfx/card-hover.mp3", volume: 0.4, rateVariance: 0.05, minIntervalMs: 80 },
  cardSelect:  { src: "/audio/sfx/card-select.mp3", rateVariance: 0.03 },
  cardDraw:    { src: "/audio/sfx/card-draw.mp3", rateVariance: 0.05 },
  cardPlay:    { src: "/audio/sfx/card-play.mp3", rateVariance: 0.05 },
  cardFlip:    { src: "/audio/sfx/card-flip.mp3", rateVariance: 0.05 },
  shuffle:     { src: "/audio/sfx/shuffle.mp3" },
  deal:        { src: "/audio/sfx/deal.mp3", rateVariance: 0.04, minIntervalMs: 60 },
  invalidMove: { src: "/audio/sfx/invalid-move.mp3", volume: 0.8, minIntervalMs: 150 },
  turnStart:   { src: "/audio/sfx/turn-start.mp3", volume: 0.8 },
  roundWin:    { src: "/audio/sfx/round-win.mp3" },
  roundLose:   { src: "/audio/sfx/round-lose.mp3" },
  gameWin:     { src: "/audio/sfx/game-win.mp3" },
  gameLose:    { src: "/audio/sfx/game-lose.mp3" },
} satisfies Record<string, SfxDef>;

export type MusicId = keyof typeof MUSIC;
export type SfxId = keyof typeof SFX;
```

### 4.2 `src/lib/audio/audioManager.ts`

Behavior this must implement:

- Preloads all SFX on `init()`. Music loads lazily on first play.
- Overlapping SFX are allowed (each `play()` is independent).
- Music loops. Switching tracks **crossfades** (about 1 s).
- Music requested before the first interaction is remembered and starts on unlock.
- Music pauses when the tab is hidden and resumes when visible.
- Settings persist to `localStorage`. Mute uses Howler's global mute.
- Missing or failed files produce one warning and are then ignored.
- The singleton lives on `globalThis` so hot reload in dev doesn't create duplicates.

```ts
import { Howl, Howler } from "howler";
import { MUSIC, SFX, type MusicId, type SfxDef, type SfxId } from "./sounds";

export type AudioSettings = {
  muted: boolean;
  musicVolume: number; // 0..1
  sfxVolume: number;   // 0..1
};

const STORAGE_KEY = "cardgame:audio-settings";
const CROSSFADE_MS = 1000;
const DEFAULT_SETTINGS: AudioSettings = { muted: false, musicVolume: 0.7, sfxVolume: 0.8 };

type Listener = () => void;
type CurrentMusic = { id: MusicId; howl: Howl; soundId: number };

class AudioManager {
  private settings: AudioSettings = DEFAULT_SETTINGS;
  private listeners = new Set<Listener>();
  private sfx = new Map<SfxId, Howl>();
  private music = new Map<MusicId, Howl>();
  private lastPlayed = new Map<SfxId, number>();
  private current: CurrentMusic | null = null;
  private wantedMusic: MusicId | null = null;
  private initialized = false;
  private unlocked = false;
  private pausedByVisibility = false;

  /* ---------- store API (for useSyncExternalStore) ---------- */
  subscribe = (listener: Listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSettings = () => this.settings;
  getServerSettings = () => DEFAULT_SETTINGS;
  private emit() {
    this.listeners.forEach((l) => l());
  }

  /* ---------- lifecycle ---------- */
  init() {
    if (this.initialized || typeof window === "undefined") return;
    this.initialized = true;
    this.settings = this.load();
    Howler.mute(this.settings.muted);

    (Object.keys(SFX) as SfxId[]).forEach((id) => {
      this.sfx.set(id, this.createHowl(SFX[id].src, false));
    });

    document.addEventListener("visibilitychange", this.onVisibilityChange);
    this.emit();
  }

  /** Call on the first user interaction. Idempotent. */
  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    const ctx = Howler.ctx;
    if (ctx && ctx.state === "suspended") void ctx.resume();
    if (this.wantedMusic) this.playMusic(this.wantedMusic);
  }

  /* ---------- SFX ---------- */
  playSfx = (id: SfxId) => {
    if (!this.initialized || !this.unlocked || this.settings.muted) return;
    const def: SfxDef = SFX[id];
    const howl = this.sfx.get(id);
    if (!howl || howl.state() !== "loaded") return; // missing/still loading: skip silently

    const now = performance.now();
    if (def.minIntervalMs && now - (this.lastPlayed.get(id) ?? 0) < def.minIntervalMs) return;
    this.lastPlayed.set(id, now);

    const soundId = howl.play();
    howl.volume((def.volume ?? 1) * this.settings.sfxVolume, soundId);
    if (def.rateVariance) {
      howl.rate(1 + (Math.random() * 2 - 1) * def.rateVariance, soundId);
    }
  };

  /* ---------- Music ---------- */
  playMusic = (id: MusicId) => {
    this.wantedMusic = id; // remembered even if we can't start yet
    if (!this.initialized || !this.unlocked) return;
    if (this.current?.id === id) return; // already playing: idempotent (safe in StrictMode)

    const howl = this.getMusicHowl(id);
    if (howl.state() === "unloaded") return;

    const prev = this.current;
    if (howl.playing()) howl.stop(); // stale fading-out instance of the same track

    howl.volume(0);
    const soundId = howl.play();
    howl.fade(0, this.musicTargetVolume(id), CROSSFADE_MS, soundId);
    this.current = { id, howl, soundId };
    this.pausedByVisibility = false;

    if (prev) {
      prev.howl.fade(prev.howl.volume(prev.soundId) as number, 0, CROSSFADE_MS, prev.soundId);
      window.setTimeout(() => {
        // Don't stop it if we switched back to this track in the meantime.
        if (this.current?.id !== prev.id) prev.howl.stop(prev.soundId);
      }, CROSSFADE_MS + 50);
    }
  };

  stopMusic = (fadeMs = 800) => {
    this.wantedMusic = null;
    const cur = this.current;
    if (!cur) return;
    this.current = null;
    cur.howl.fade(cur.howl.volume(cur.soundId) as number, 0, fadeMs, cur.soundId);
    window.setTimeout(() => {
      if (this.current?.id !== cur.id) cur.howl.stop(cur.soundId);
    }, fadeMs + 50);
  };

  /* ---------- Settings ---------- */
  setMuted = (muted: boolean) => this.update({ muted });
  toggleMute = () => this.update({ muted: !this.settings.muted });
  setMusicVolume = (v: number) => this.update({ musicVolume: clamp01(v) });
  setSfxVolume = (v: number) => this.update({ sfxVolume: clamp01(v) });

  private update(patch: Partial<AudioSettings>) {
    this.settings = { ...this.settings, ...patch };
    if (typeof window !== "undefined") {
      Howler.mute(this.settings.muted);
      if (this.current) {
        this.current.howl.volume(this.musicTargetVolume(this.current.id), this.current.soundId);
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
      if (!raw) return DEFAULT_SETTINGS;
      const parsed = JSON.parse(raw) as Partial<AudioSettings>;
      return {
        muted: typeof parsed.muted === "boolean" ? parsed.muted : DEFAULT_SETTINGS.muted,
        musicVolume: clamp01(parsed.musicVolume ?? DEFAULT_SETTINGS.musicVolume),
        sfxVolume: clamp01(parsed.sfxVolume ?? DEFAULT_SETTINGS.sfxVolume),
      };
    } catch {
      return DEFAULT_SETTINGS;
    }
  }

  /* ---------- internals ---------- */
  private musicTargetVolume(id: MusicId) {
    return (MUSIC[id].volume ?? 1) * this.settings.musicVolume;
  }

  private getMusicHowl(id: MusicId) {
    let howl = this.music.get(id);
    if (!howl) {
      howl = this.createHowl(MUSIC[id].src, true);
      this.music.set(id, howl);
    }
    return howl;
  }

  private createHowl(src: string, loop: boolean) {
    return new Howl({
      src: [src],
      loop,
      preload: true,
      // Web Audio gives seamless loops. For very large music files (>10 MB),
      // switch music to `html5: true` (streaming) and accept a tiny loop gap.
      html5: false,
      onloaderror: (_id, err) => console.warn(`[audio] could not load ${src}`, err),
      onplayerror: function (this: Howl) {
        // Audio was locked at play time: retry once Howler unlocks.
        this.once("unlock", () => this.play());
      },
    });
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

function clamp01(n: number) {
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}

// Survive hot module reload in dev: one manager per page, not one per reload.
const g = globalThis as unknown as { __audioManager?: AudioManager };
export const audioManager: AudioManager = (g.__audioManager ??= new AudioManager());
```

> If importing `howler` causes a `window is not defined` error during SSR in this project's setup,
> switch to a dynamic `await import("howler")` inside `init()` instead of a top-level import.

### 4.3 `src/hooks/useAudio.ts`

```ts
"use client";

import { useEffect, useSyncExternalStore } from "react";
import { audioManager } from "@/lib/audio/audioManager";
import type { MusicId, SfxId } from "@/lib/audio/sounds";

// Stable references (safe to use in dependency arrays).
const api = {
  playSfx: (id: SfxId) => audioManager.playSfx(id),
  playMusic: (id: MusicId) => audioManager.playMusic(id),
  stopMusic: (fadeMs?: number) => audioManager.stopMusic(fadeMs),
  toggleMute: () => audioManager.toggleMute(),
  setMuted: (m: boolean) => audioManager.setMuted(m),
  setMusicVolume: (v: number) => audioManager.setMusicVolume(v),
  setSfxVolume: (v: number) => audioManager.setSfxVolume(v),
};

export function useAudioSettings() {
  return useSyncExternalStore(
    audioManager.subscribe,
    audioManager.getSettings,
    audioManager.getServerSettings, // identical to first client render, so no hydration mismatch
  );
}

export function useAudio() {
  const settings = useAudioSettings();
  return { settings, ...api };
}

/** Declare which track a screen wants. Same track again = no-op; a different track = crossfade. */
export function useMusic(track: MusicId | null) {
  useEffect(() => {
    if (track) audioManager.playMusic(track);
  }, [track]);
}
```

Non-React code (a game engine class, a reducer wrapper) can import `audioManager` directly.

### 4.4 `src/components/audio/AudioProvider.tsx`

```tsx
"use client";

import { useEffect, type ReactNode } from "react";
import { audioManager } from "@/lib/audio/audioManager";

const UNLOCK_EVENTS = ["pointerdown", "touchend", "click", "keydown"] as const;

export function AudioProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    audioManager.init();
    const unlock = () => audioManager.unlock();
    // Capture phase so audio is unlocked BEFORE the clicked button's own handler runs.
    UNLOCK_EVENTS.forEach((e) => window.addEventListener(e, unlock, { capture: true }));
    return () => {
      UNLOCK_EVENTS.forEach((e) => window.removeEventListener(e, unlock, { capture: true }));
    };
  }, []);

  return <>{children}</>;
}
```

Mount it once in the root layout so music keeps playing across route changes:

```tsx
// src/app/layout.tsx
import { AudioProvider } from "@/components/audio/AudioProvider";
import { AudioControls } from "@/components/audio/AudioControls";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AudioProvider>
          {children}
          <AudioControls />
        </AudioProvider>
      </body>
    </html>
  );
}
```

### 4.5 `src/components/audio/AudioControls.tsx`

A mute button is always visible. Volume sliders live in a small panel. Match the game's existing
visual style; the classes below are a neutral starting point.

```tsx
"use client";

import { useState } from "react";
import { useAudio } from "@/hooks/useAudio";

export function AudioControls() {
  const { settings, toggleMute, setMusicVolume, setSfxVolume, playSfx } = useAudio();
  const [open, setOpen] = useState(false);

  const btn =
    "grid h-10 w-10 place-items-center rounded-full bg-black/60 text-lg text-white " +
    "backdrop-blur transition hover:bg-black/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400";

  return (
    <div className="fixed right-4 top-4 z-50 flex flex-col items-end gap-2">
      <div className="flex gap-2">
        <button
          type="button"
          className={btn}
          onClick={toggleMute}
          aria-pressed={settings.muted}
          aria-label={settings.muted ? "Unmute audio" : "Mute audio"}
        >
          {settings.muted ? "🔇" : "🔊"}
        </button>
        <button
          type="button"
          className={btn}
          onClick={() => {
            playSfx(open ? "menuClose" : "menuOpen");
            setOpen((o) => !o);
          }}
          aria-expanded={open}
          aria-label="Audio settings"
        >
          ⚙️
        </button>
      </div>

      {open && (
        <div className="w-64 space-y-4 rounded-xl bg-black/80 p-4 text-sm text-white shadow-lg backdrop-blur">
          <label className="block">
            <span className="flex justify-between">
              <span>Music</span>
              <span>{Math.round(settings.musicVolume * 100)}%</span>
            </span>
            <input
              type="range" min={0} max={1} step={0.01}
              value={settings.musicVolume}
              onChange={(e) => setMusicVolume(Number(e.target.value))}
              className="mt-1 w-full accent-amber-400"
            />
          </label>
          <label className="block">
            <span className="flex justify-between">
              <span>Sound effects</span>
              <span>{Math.round(settings.sfxVolume * 100)}%</span>
            </span>
            <input
              type="range" min={0} max={1} step={0.01}
              value={settings.sfxVolume}
              onChange={(e) => setSfxVolume(Number(e.target.value))}
              onPointerUp={() => playSfx("buttonClick")} // audible preview on release
              className="mt-1 w-full accent-amber-400"
            />
          </label>
        </div>
      )}
    </div>
  );
}
```

---

## 5. Wiring audio into the game

### 5.1 Music

- Main menu screen: `useMusic("menu")`
- Game screen: `useMusic("game")`
- Leaving to a screen with no music: call `stopMusic()`.

Menu music starts on the player's **first click or tap anywhere**. If the design allows, add an
explicit "Click to start" or "Play" screen so the first interaction is natural.

### 5.2 Sound effect map

| Game event | Sound ID | Where to trigger |
|---|---|---|
| Any button press | `buttonClick` | Shared Button component's `onClick`, so it isn't added per button |
| Open / close menus, panels, modals | `menuOpen` / `menuClose` | The open/close handler |
| Pointer hovers a card | `cardHover` | `onPointerEnter`, **only for mouse** (`e.pointerType === "mouse"`) |
| Card selected | `cardSelect` | Selection handler |
| Draw a card | `cardDraw` | Draw action |
| Play a card | `cardPlay` | Play action |
| Flip a card | `cardFlip` | Flip action, or the start of the flip animation |
| Shuffle deck | `shuffle` | Shuffle action |
| Deal cards | `deal` | Each dealt card (staggered with the animation) |
| Rejected action | `invalidMove` | The branch where validation fails |
| Turn begins | `turnStart` | `useGameSounds` (state-driven) |
| Round won / lost | `roundWin` / `roundLose` | `useGameSounds` |
| Game won / lost | `gameWin` / `gameLose` | `useGameSounds` |

### 5.3 Rules for clean integration

- **Player actions:** call `playSfx` inside the existing event handler or action function, next to
  the state update. Don't create new wrapper layers around game logic.
- **State-change sounds** (turn start, round/game result): put them all in **one** hook,
  `useGameSounds`, that watches game state and fires on *changes only*. Mount it once in the game
  screen. This keeps components free of audio calls.
- **Never fire on initial mount**, and never during render. Track the previous value in a `ref` so
  React StrictMode's double-invoked effects don't double-play a sound.

```ts
// src/hooks/useGameSounds.ts: adapt the state names to this game's actual state
"use client";

import { useEffect, useRef } from "react";
import { audioManager } from "@/lib/audio/audioManager";

export function useGameSounds(state: {
  currentPlayer: string;       // or turn index
  roundResult: "win" | "lose" | null;
  gameResult: "win" | "lose" | null;
}) {
  const prev = useRef(state);

  useEffect(() => {
    const p = prev.current;

    if (state.currentPlayer !== p.currentPlayer) audioManager.playSfx("turnStart");

    if (state.roundResult && state.roundResult !== p.roundResult) {
      audioManager.playSfx(state.roundResult === "win" ? "roundWin" : "roundLose");
    }
    if (state.gameResult && state.gameResult !== p.gameResult) {
      audioManager.playSfx(state.gameResult === "win" ? "gameWin" : "gameLose");
    }

    prev.current = state;
  }, [state]);
}
```

(If the game uses an external store, subscribe there instead of passing state in.)

---

## 6. Edge cases the implementation must handle

- First load, no interaction yet: nothing plays; `playMusic` is queued and starts on unlock.
- Rapid scene changes: `playMusic` for the already-playing track is a no-op, and a different track crossfades.
- React StrictMode (dev): double effects must not create duplicate music loops.
- Hot reload (dev): no duplicate managers (see `globalThis` singleton).
- Tab hidden: music pauses and resumes on return. It must not restart from the beginning.
- Muted: no SFX play and music is silent. Unmuting restores sound instantly.
- Missing file: one `console.warn`, no thrown error, no broken UI.
- Mobile (especially iOS Safari): the first tap unlocks audio. Do not rely on `hover`.
- Many rapid triggers (hover, deal): throttled via `minIntervalMs`.
- Volume sliders: changes apply live to currently playing music.

---

## 7. Testing checklist

- [ ] Fresh page load: silent. First click starts menu music.
- [ ] Menu to game: menu track fades out while the game track fades in. Never two loud tracks.
- [ ] Music loops without an audible gap or restart glitch.
- [ ] Every SFX in the table in 5.2 fires exactly once per event.
- [ ] Rapidly playing cards: sounds overlap cleanly and slightly vary in pitch.
- [ ] Mute button works at all times, and the mute state survives a page reload.
- [ ] Music and SFX sliders are independent, and both survive a reload.
- [ ] Switching browser tabs pauses and resumes music.
- [ ] Deleting an SFX file does not crash the game (warning only).
- [ ] `npm run build` passes with no SSR errors (`window is not defined`).
- [ ] Tested on a real phone (iOS Safari and Android Chrome).

---

## 8. How to add or replace a sound

**Replace an existing sound:** overwrite the file at the same path in `public/audio/sfx/` (or
`music/`). No code changes.

**Add a new sound effect:**
1. Drop the file in `public/audio/sfx/`.
2. Add an entry to `SFX` in `src/lib/audio/sounds.ts`.
3. Call `playSfx("yourNewId")` where it should happen. TypeScript will autocomplete and validate the name.

**Add a new music track:** drop the file in `public/audio/music/`, add it to `MUSIC`, and use
`useMusic("yourTrack")` on the relevant screen.

---

## 9. Optional enhancements (only after everything above works)

- **Ducking:** briefly lower music volume (to about 30%) while `gameWin` / `gameLose` jingles play.
- **Audio sprites:** combine many short SFX into one file if load time becomes an issue.
- **Credits page:** list sound/music licenses and attributions if any assets require them.

---

## 10. Definition of done

- All checklist items in section 7 pass.
- No game rules or logic were changed, only audio calls added.
- No component references an audio file path or creates its own `Audio`/`Howl`.
- The final response lists every place a sound is triggered (file and function), plus any filenames
  in `public/audio/` that were expected but not found.