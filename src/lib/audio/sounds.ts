/**
 * Audio catalog — the only module that knows where sound files live.
 *
 * Paths are URLs under `public/` (no `public/` prefix). The files in
 * `public/audio/music/` are not committed yet; the expected names are
 * `menu.mp3` and `game.mp3`, and the manager treats missing files as silent
 * with a single warning.
 */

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
  /** Ignore repeat triggers within this window (ms). Prevents hover/spam. */
  minIntervalMs?: number;
};

export const MUSIC = {
  menu: { src: "/audio/music/menu.mp3", volume: 0.6 },
  game: { src: "/audio/music/game.mp3", volume: 0.5 },
} satisfies Record<string, MusicDef>;

/**
 * Game events use the files actually shipped in `public/audio/sfx/`:
 * - there is no dedicated hover, menu-open/close, deal or round sound, so
 *   those reuse `button_click.mp3` / `card_slide_1.mp3` / `card_shuffle.mp3`
 *   or are folded into the game result;
 * - draws alternate between the two pickup files.
 */
export const SFX = {
  buttonClick: { src: "/audio/sfx/button_click.mp3", volume: 0.7 },
  cardSelect: {
    src: "/audio/sfx/card_slide_1.mp3",
    volume: 0.5,
    rateVariance: 0.04,
    minIntervalMs: 50,
  },
  cardDraw1: {
    src: "/audio/sfx/pickup_card_1.mp3",
    volume: 0.8,
    rateVariance: 0.03,
  },
  cardDraw2: {
    src: "/audio/sfx/pickup_card_2.mp3",
    volume: 0.8,
    rateVariance: 0.03,
  },
  cardPlay: {
    src: "/audio/sfx/card_slide_1.mp3",
    volume: 0.8,
    rateVariance: 0.05,
    minIntervalMs: 40,
  },
  cardFlip: {
    src: "/audio/sfx/card_slide_1.mp3",
    volume: 0.55,
    rateVariance: 0.04,
    minIntervalMs: 100,
  },
  shuffle: { src: "/audio/sfx/card_shuffle.mp3", volume: 0.9, minIntervalMs: 300 },
  invalidMove: {
    src: "/audio/sfx/bad_beep.mp3",
    volume: 0.8,
    minIntervalMs: 180,
  },
  wrongMatch: {
    src: "/audio/sfx/bad_beep.mp3",
    volume: 0.8,
    minIntervalMs: 120,
  },
  correctMatch: {
    src: "/audio/sfx/high_ding.mp3",
    volume: 0.78,
    minIntervalMs: 120,
  },
  turnStart: { src: "/audio/sfx/high_ding.mp3", volume: 0.4 },
  dutchCall: { src: "/audio/sfx/reception_bell.mp3", volume: 0.85 },
  gameWin: { src: "/audio/sfx/high_ding.mp3", volume: 0.9 },
  gameLose: { src: "/audio/sfx/low_ding.mp3", volume: 0.8 },
} satisfies Record<string, SfxDef>;

export type MusicId = keyof typeof MUSIC;
export type SfxId = keyof typeof SFX;
