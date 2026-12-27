import { describe, expect, it } from "vitest";
import type { GameView } from "@/game/types";
import {
  DEAL_END_PAUSE_MS,
  DEAL_FLIGHT_MS,
  DEAL_INTRO_MS,
  DEAL_REDUCED_FADE_MS,
  DEAL_REVEAL_MS,
  DEAL_STAGGER_MS,
  DEAL_TOTAL_BUDGET_MS,
  buildDealSchedule,
  dealDisplayView,
  dealEventTimes,
  dealSnapshotAt,
  dealSoundTiming,
} from "./deal-schedule";

function makeView(options: {
  hand?: number;
  opponents?: number[];
  drawPileCount?: number;
} = {}): GameView {
  const hand = options.hand ?? 6;
  const opponents = options.opponents ?? [6, 6];
  const players = [
    {
      id: "you",
      name: "You",
      seat: 0,
      isHost: true,
      connected: true,
      cardCount: hand,
      disconnectedAt: null,
    },
    ...opponents.map((cardCount, index) => ({
      id: `p${index + 1}`,
      name: `P${index + 1}`,
      seat: index + 1,
      isHost: false,
      connected: true,
      cardCount,
      disconnectedAt: null,
    })),
  ];
  return {
    youId: "you",
    phase: "playing",
    stepKind: "setupPeek",
    turnPlayerId: "you",
    deadlineAt: 100_000,
    drawPileCount: options.drawPileCount ?? 24,
    discardPileCount: 0,
    serverNow: 1_000,
    discardTop: null,
    players,
    myGrid: Array.from({ length: hand }, (_, index) => ({
      index,
      cardId: `public-card-${index}`,
      revealed: null,
      revealedUntil: null,
    })),
    drawnCard: null,
    matchWindow: null,
    canBurn: false,
    canFinishMatching: false,
    myGridVersion: 0,
    myMatch: null,
    selectedIndex: null,
    activePeeks: [],
    canDraw: false,
    canDiscardDrawn: false,
    canSwapDrawn: false,
    canDutchCall: false,
    myPeekTokens: 0,
    myQueenTokens: 0,
    queenResolverId: null,
    dutchCallerId: null,
    result: null,
  };
}

describe("deal-at-start schedule (Step 6)", () => {
  it("derives the full deck count and deals round-robin in seat order", () => {
    const view = makeView({ hand: 3, opponents: [3, 3], drawPileCount: 30 });
    const schedule = buildDealSchedule(view);

    expect(schedule.totalCards).toBe(9);
    expect(schedule.fullDeckCount).toBe(39);
    expect(schedule.finalDrawCount).toBe(30);
    expect(schedule.cardCounts).toEqual({ you: 3, p1: 3, p2: 3 });

    // Seat order, one card each per round.
    expect(schedule.cards.map((card) => `${card.playerId}:${card.cardIndex}`)).toEqual([
      "you:0",
      "p1:0",
      "p2:0",
      "you:1",
      "p1:1",
      "p2:1",
      "you:2",
      "p1:2",
      "p2:2",
    ]);

    // The viewer's cards reuse the real opaque card ids from the view.
    expect(
      schedule.cards.filter((card) => card.self).map((card) => card.cardId),
    ).toEqual(["public-card-0", "public-card-1", "public-card-2"]);
    expect(schedule.cards.every((card) => card.cardId.length > 0)).toBe(true);
  });

  it("uses the 500 ms intro / 400 ms flight / 80 ms stagger cadence for a normal deal", () => {
    const schedule = buildDealSchedule(makeView());
    expect(schedule.introMs).toBe(DEAL_INTRO_MS);
    expect(schedule.flightMs).toBe(DEAL_FLIGHT_MS);
    expect(schedule.staggerMs).toBe(DEAL_STAGGER_MS);
    expect(schedule.endPauseMs).toBe(DEAL_END_PAUSE_MS);
    expect(schedule.revealMs).toBe(DEAL_REVEAL_MS);
    expect(schedule.cards[0]!.startAt).toBe(DEAL_INTRO_MS);
    expect(schedule.cards[0]!.landAt).toBe(DEAL_INTRO_MS + DEAL_FLIGHT_MS);
    expect(schedule.cards[1]!.startAt).toBe(DEAL_INTRO_MS + DEAL_STAGGER_MS);
    expect(schedule.cards[1]!.startAt - schedule.cards[0]!.startAt).toBe(80);
    // 18 cards × ~2.56 s fits inside the ~2.6 s budget (≈ 2.5 s target).
    expect(schedule.endAt).toBeLessThanOrEqual(DEAL_TOTAL_BUDGET_MS);
    expect(schedule.endAt).toBeGreaterThan(2_400);
  });

  it("shrinks the stagger so larger tables stay within the ~2.5 s budget", () => {
    const schedule = buildDealSchedule(
      makeView({ hand: 12, opponents: [12, 12, 12], drawPileCount: 24 }),
    );
    expect(schedule.totalCards).toBe(48);
    expect(schedule.staggerMs).toBeLessThan(DEAL_STAGGER_MS);
    expect(schedule.staggerMs).toBeGreaterThan(0);
    expect(schedule.endAt).toBeLessThanOrEqual(DEAL_TOTAL_BUDGET_MS);
    const last = schedule.cards.at(-1)!;
    expect(schedule.endAt).toBe(last.landAt + schedule.endPauseMs);
  });

  it("ticks the draw pile down at each flight start and keeps the final count", () => {
    const schedule = buildDealSchedule(makeView({ hand: 2, opponents: [2] }));
    expect(schedule.fullDeckCount).toBe(schedule.finalDrawCount + 4);

    const start = dealSnapshotAt(schedule, 0);
    expect(start.phase).toBe("intro");
    expect(start.drawCount).toBe(schedule.fullDeckCount);
    expect(start.started).toBe(0);
    expect(start.landed).toBe(0);
    expect(start.pendingSelfSlots).toEqual(new Set([0, 1]));
    expect(start.landedSelfSlots.size).toBe(0);
    expect(start.landedByPlayer).toEqual({ you: 0, p1: 0 });

    const firstStart = dealSnapshotAt(schedule, schedule.cards[0]!.startAt);
    expect(firstStart.started).toBe(1);
    expect(firstStart.drawCount).toBe(schedule.fullDeckCount - 1);
    expect(firstStart.active.map((card) => card.key)).toEqual(["you:0"]);
    expect(firstStart.landed).toBe(0);

    const firstLanding = dealSnapshotAt(
      schedule,
      schedule.cards[0]!.landAt + 1,
    );
    expect(firstLanding.landed).toBe(1);
    expect(firstLanding.landedSelfSlots).toEqual(new Set([0]));
    expect(firstLanding.pendingSelfSlots).toEqual(new Set([1]));
    expect(firstLanding.landedByPlayer).toEqual({ you: 1, p1: 0 });

    const done = dealSnapshotAt(schedule, schedule.endAt);
    expect(done.allLanded).toBe(true);
    expect(done.phase).toBe("pause");
    expect(done.started).toBe(4);
    expect(done.drawCount).toBe(schedule.finalDrawCount);
    expect(done.pendingSelfSlots.size).toBe(0);
    expect(done.active).toEqual([]);
  });

  it("aligns the deal sound with the first flight and the end of the gesture", () => {
    const schedule = buildDealSchedule(makeView());
    const timing = dealSoundTiming(schedule);
    expect(timing.delayMs).toBe(schedule.cards[0]!.startAt);
    expect(timing.delayMs).toBe(DEAL_INTRO_MS);
    expect(timing.delayMs + timing.durationMs).toBe(schedule.endAt);

    const reduced = buildDealSchedule(makeView(), { reduced: true });
    expect(dealSoundTiming(reduced)).toEqual({
      delayMs: 0,
      durationMs: reduced.endAt,
    });
  });

  it("includes every timer instant exactly once and ends at endAt", () => {
    const schedule = buildDealSchedule(makeView({ hand: 2, opponents: [2] }));
    const times = dealEventTimes(schedule);
    expect(times[0]).toBe(0);
    expect(times.at(-1)).toBe(schedule.endAt);
    expect(new Set(times).size).toBe(times.length);
    for (const card of schedule.cards) {
      expect(times).toContain(card.startAt);
      expect(times).toContain(card.landAt);
    }
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it("reduced motion skips flights and fades the completed hands in together", () => {
    const schedule = buildDealSchedule(makeView({ hand: 2, opponents: [2] }), {
      reduced: true,
    });
    expect(schedule.reduced).toBe(true);
    expect(schedule.introMs).toBe(0);
    expect(schedule.flightMs).toBe(0);
    expect(schedule.staggerMs).toBe(0);
    expect(schedule.fadeMs).toBe(DEAL_REDUCED_FADE_MS);
    expect(schedule.endAt).toBe(DEAL_REDUCED_FADE_MS + DEAL_END_PAUSE_MS);

    const snapshot = dealSnapshotAt(schedule, 0);
    expect(snapshot.phase).toBe("fade");
    expect(snapshot.started).toBe(4);
    expect(snapshot.landed).toBe(4);
    expect(snapshot.drawCount).toBe(schedule.finalDrawCount);
    expect(snapshot.landedSelfSlots).toEqual(new Set([0, 1]));
    expect(snapshot.pendingSelfSlots.size).toBe(0);
    expect(snapshot.landedByPlayer).toEqual({ you: 2, p1: 2 });
    expect(dealEventTimes(schedule)).toEqual([
      0,
      schedule.fadeMs,
      schedule.endAt,
    ]);
  });

  it("scales every time for the lab's 0.25× slow-motion toggle", () => {
    const normal = buildDealSchedule(makeView());
    const slow = buildDealSchedule(makeView(), { timeScale: 4 });
    expect(slow.timeScale).toBe(4);
    expect(slow.introMs).toBe(normal.introMs * 4);
    expect(slow.flightMs).toBe(normal.flightMs * 4);
    expect(slow.endPauseMs).toBe(normal.endPauseMs * 4);
    expect(slow.revealMs).toBe(normal.revealMs * 4);
    expect(slow.cards[0]!.startAt).toBe(normal.cards[0]!.startAt * 4);
    expect(slow.endAt).toBe(normal.endAt * 4);

    const reduced = buildDealSchedule(makeView(), { reduced: true, timeScale: 4 });
    expect(reduced.fadeMs).toBe(DEAL_REDUCED_FADE_MS * 4);
    expect(reduced.endAt).toBe(
      (DEAL_REDUCED_FADE_MS + DEAL_END_PAUSE_MS) * 4,
    );
  });

  it("dealDisplayView blanks the turn/timer chrome and exposes landed counts", () => {
    const view = makeView({ hand: 2, opponents: [2], drawPileCount: 20 });
    const schedule = buildDealSchedule(view);
    const snapshot = dealSnapshotAt(schedule, schedule.cards[0]!.landAt + 1);
    const display = dealDisplayView(view, schedule, snapshot);

    expect(display.turnPlayerId).toBeNull();
    expect(display.activePeeks).toEqual([]);
    // By the first landing all four flights have left the pile.
    expect(display.drawPileCount).toBe(schedule.finalDrawCount);
    expect(display.discardPileCount).toBe(0);
    expect(display.discardTop).toBeNull();
    expect(display.players.find((player) => player.id === "you")!.cardCount).toBe(1);
    expect(display.players.find((player) => player.id === "p1")!.cardCount).toBe(0);
    // Card identities stay intact so the deal hands off to later flights.
    expect(display.myGrid.map((card) => card.cardId)).toEqual([
      "public-card-0",
      "public-card-1",
    ]);
  });
});
