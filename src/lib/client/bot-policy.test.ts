import { describe, expect, it } from "vitest";
import { projectView } from "@/game/view";
import { card, makeFixture } from "@/game/testkit";
import type { Rank } from "@/game/types";
import {
  createBotMemory,
  decideBotAction,
  noteBotAction,
  resetBotMemory,
} from "./bot-policy";

/**
 * The practice bots may only act on their own projection. These tests pin
 * the extra capability the 2026-12-16 change added: a bot remembers a card
 * it legitimately saw after the 8 s reveal window closes, and forgets it
 * when the grid changes in a way it did not account for.
 */

const START = 1_000;

function seenView() {
  const state = makeFixture({
    grids: [[card("7", "S"), card("2", "H")], [card("5", "D")]],
    step: { kind: "setupPeek", deadlineAt: START + 30_000 },
    peekTokens: [1, 0],
    reveals: [
      {
        playerId: "p0",
        cardIndex: 0,
        cardId: "d0-S-7",
        until: START + 8_000,
        kind: "setup",
      },
    ],
  });
  return projectView(state, "p0", START);
}

function windowView(options: {
  now: number;
  gridVersion?: number;
  rank?: Rank;
}) {
  const state = makeFixture({
    grids: [[card("7", "S"), card("2", "H")], [card("5", "D")]],
    step: {
      kind: "matchWindow",
      rank: options.rank ?? "7",
      deadlineAt: START + 60_000,
    },
    gridVersions: [options.gridVersion ?? 0, 0],
    discardPile: [card("7", "H")],
  });
  return projectView(state, "p0", options.now);
}

describe("practice bot policy", () => {
  it("burns a card it peeked earlier even after the reveal window closed", () => {
    const bot = createBotMemory("p0", "Maya");
    const peeked = seenView();
    expect(peeked.myGrid[0]?.revealed?.rank).toBe("7");

    decideBotAction(bot, peeked, START);
    expect(bot.known.get(0)).toBe("7");

    const later = windowView({ now: START + 9_000 });
    expect(later.myGrid[0]?.revealed).toBeNull();
    expect(decideBotAction(bot, later, START + 9_000)).toEqual({
      type: "burn",
      cardIndex: 0,
      gridVersion: 0,
    });
  });

  it("forgets stale slot knowledge when the grid changed unexpectedly", () => {
    const bot = createBotMemory("p0", "Maya");
    decideBotAction(bot, seenView(), START);
    expect(bot.known.get(0)).toBe("7");

    // A queen swap (or any other unmodelled grid change) bumped the version.
    const moved = windowView({ now: START + 9_000, gridVersion: 1 });
    expect(decideBotAction(bot, moved, START + 9_000)).toBeNull();
    expect(bot.known.size).toBe(0);
  });

  it("shifts remembered slots after its own correct burn", () => {
    const bot = createBotMemory("p0", "Maya");
    bot.known = new Map([
      [0, "7"],
      [2, "9"],
    ]);
    bot.knownVersion = 0;
    noteBotAction(bot, { type: "burn", cardIndex: 0, gridVersion: 0 }, 1, true);
    expect(bot.known).toEqual(new Map([[1, "9"]]));
    expect(bot.knownVersion).toBe(1);
  });

  it("resets everything for a fresh deal", () => {
    const bot = createBotMemory("p0", "Maya");
    bot.known.set(0, "7");
    bot.peeked.add(0);
    resetBotMemory(bot);
    expect(bot.known.size).toBe(0);
    expect(bot.peeked.size).toBe(0);
    expect(bot.knownVersion).toBeNull();
  });
});
