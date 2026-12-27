import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { GameEvent } from "@/game/types";
import {
  DEFAULT_AUDIO_SETTINGS,
  normaliseSettings,
  sfxPlaybackRate,
} from "./audioManager";
import { drawSfxId, gameOverSfxId, sfxForGameEvent } from "./sound-map";
import { MUSIC, SFX } from "./sounds";

describe("audio catalog", () => {
  it("references only real SFX files in public/audio/sfx", () => {
    const publicDir = join(process.cwd(), "public");
    for (const def of Object.values(SFX)) {
      expect(def.src.startsWith("/audio/sfx/")).toBe(true);
      expect(existsSync(join(publicDir, def.src))).toBe(true);
    }
  });

  it("uses every shipped SFX file", () => {
    const referenced = new Set(
      Object.values(SFX).map((def) => def.src.replace("/audio/sfx/", "")),
    );
    const files = readdirSync(join(process.cwd(), "public/audio/sfx")).filter(
      (name) => name.endsWith(".mp3"),
    );
    expect([...referenced].sort()).toEqual(files.sort());
  });

  it("keeps the expected music paths even before files are added", () => {
    expect(MUSIC.menu.src).toBe("/audio/music/menu.mp3");
    expect(MUSIC.game.src).toBe("/audio/music/game.mp3");
  });
});

describe("game event → sound mapping", () => {
  const target = { playerId: "p1", cardIndex: 0 };

  it("plays a pickup variant when a card is drawn or a penalty added", () => {
    expect(["cardDraw1", "cardDraw2"]).toContain(drawSfxId());
    for (const event of [
      { type: "cardDrawn", playerId: "p1" } as const,
      { type: "penaltyAdded", playerId: "p1" } as const,
    ] satisfies GameEvent[]) {
      const sounds = sfxForGameEvent(event);
      expect(sounds).toHaveLength(1);
      expect(["cardDraw1", "cardDraw2"]).toContain(sounds[0]);
    }
  });

  it("maps discard, queen swap, correct/wrong burn, and Dutch Call", () => {
    expect(
      sfxForGameEvent({
        type: "cardDiscarded",
        playerId: "p1",
        rank: "7",
        suit: "H",
        cardIndex: null,
      }),
    ).toEqual(["cardPlay"]);
    expect(
      sfxForGameEvent({
        type: "cardDiscarded",
        playerId: "p1",
        rank: "7",
        suit: "H",
        cardIndex: 2,
      }),
    ).toEqual(["cardPlay"]);
    expect(sfxForGameEvent({ type: "queenSwapped", a: target, b: target })).toEqual([
      "cardPlay",
    ]);
    expect(
      sfxForGameEvent({
        type: "burned",
        playerId: "p1",
        rank: "Q",
        correct: true,
        cardIndex: 1,
        penalty: false,
      }),
    ).toEqual(["correctMatch"]);
    expect(
      sfxForGameEvent({
        type: "burned",
        playerId: "p1",
        rank: null,
        correct: false,
        cardIndex: 1,
        penalty: true,
      }),
    ).toEqual(["wrongMatch"]);
    expect(sfxForGameEvent({ type: "dutchCalled", playerId: "p1" })).toEqual([
      "dutchCall",
    ]);
  });

  it("leaves events without a dedicated sound silent", () => {
    expect(sfxForGameEvent({ type: "gameStarted" })).toEqual([]);
    expect(
      sfxForGameEvent({ type: "peeked", playerId: "p1", cardIndex: 0, kind: "setup" }),
    ).toEqual([]);
    expect(sfxForGameEvent({ type: "turnPassed", playerId: "p1" })).toEqual([]);
  });

  it("picks win/lose relative to the viewer", () => {
    const standings = [
      { playerId: "p1", isWinner: false },
      { playerId: "p2", isWinner: true },
    ];
    expect(gameOverSfxId(standings, "p2")).toBe("gameWin");
    expect(gameOverSfxId(standings, "p1")).toBe("gameLose");
  });
});

describe("timed SFX playback", () => {
  it("computes the rate that fits a clip to its animation window", () => {
    // 930 ms shuffle stretched across a 2.06 s deal window.
    expect(sfxPlaybackRate(930, 2060)).toBeCloseTo(0.4515, 3);
    expect(sfxPlaybackRate(930, 930)).toBe(1);
    expect(sfxPlaybackRate(930, 465)).toBe(2);
  });

  it("rejects unusable durations", () => {
    expect(sfxPlaybackRate(0, 1000)).toBeNull();
    expect(sfxPlaybackRate(930, 0)).toBeNull();
    expect(sfxPlaybackRate(Number.NaN, 1000)).toBeNull();
    expect(sfxPlaybackRate(930, Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("audio settings", () => {
  it("falls back to defaults for missing or invalid stored data", () => {
    expect(normaliseSettings(null)).toEqual(DEFAULT_AUDIO_SETTINGS);
    expect(normaliseSettings("broken")).toEqual(DEFAULT_AUDIO_SETTINGS);
    expect(
      normaliseSettings({ muted: "yes", musicVolume: "loud", sfxVolume: {} }),
    ).toEqual(DEFAULT_AUDIO_SETTINGS);
  });

  it("clamps volumes and preserves valid values", () => {
    expect(
      normaliseSettings({ muted: true, musicVolume: 2, sfxVolume: -1 }),
    ).toEqual({ muted: true, musicVolume: 1, sfxVolume: 0 });
    expect(
      normaliseSettings({ muted: false, musicVolume: 0.42, sfxVolume: 0.25 }),
    ).toEqual({ muted: false, musicVolume: 0.42, sfxVolume: 0.25 });
  });
});
