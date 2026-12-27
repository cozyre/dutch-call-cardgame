import {
  DEAL_END_PAUSE_MS,
  DEAL_FLIGHT_MS,
  DEAL_INTRO_MS,
  DEAL_REDUCED_FADE_MS,
  DEAL_REVEAL_MS,
  DEAL_STAGGER_MS,
  DEAL_TOTAL_BUDGET_MS,
} from "@/components/card/card-motion";
import type { GameView } from "@/game/types";

/**
 * Game-start deal choreography — pure schedule helpers.
 *
 * The board shells (GameBoard / CardPlayground) snapshot the new `GameView`
 * when the `gameStarted` event arrives, build a `DealSchedule`, and let a
 * timer hook walk the event times (intro shuffle → staggered flights → short
 * landing pause). Nothing here touches the DOM or the clock, so the timing
 * rules can be unit-tested directly.
 *
 * The schedule uses the viewer's real card ids (`myGrid[].cardId` = the
 * opaque publicId) so a dealt card hands off to the same `<Card>` DOM node
 * later swaps / burns / penalty flights use. Opponent cards are count-only
 * in `GameView`, so their deal gesture uses synthetic slot ids like the
 * existing opponent fan.
 */

export {
  DEAL_END_PAUSE_MS,
  DEAL_FLIGHT_MS,
  DEAL_INTRO_MS,
  DEAL_REDUCED_FADE_MS,
  DEAL_REVEAL_MS,
  DEAL_STAGGER_MS,
  DEAL_TOTAL_BUDGET_MS,
};

export interface DealCard {
  /** Unique within one deal: `playerId:cardIndex`. */
  key: string;
  playerId: string;
  /** Destination slot index in that player's hand (0-based). */
  cardIndex: number;
  /** Real publicId for the viewer's cards, synthetic id for opponents. */
  cardId: string;
  /** True for the viewer's own hand (measured slot destination). */
  self: boolean;
  /** Flight start, ms from deal start (includes the intro shuffle). */
  startAt: number;
  /** Landing time, ms from deal start. */
  landAt: number;
}

export interface DealSchedule {
  reduced: boolean;
  /** Playback-speed multiplier captured when the schedule was built. */
  timeScale: number;
  introMs: number;
  flightMs: number;
  staggerMs: number;
  endPauseMs: number;
  revealMs: number;
  /** Reduced-motion hand fade length. */
  fadeMs: number;
  /** Cards to deal (round-robin order across seats). */
  totalCards: number;
  /** Draw pile before any card leaves: remaining + all dealt cards. */
  fullDeckCount: number;
  /** Draw pile after the last card leaves. */
  finalDrawCount: number;
  /** Final card count per player at the start of the deal. */
  cardCounts: Record<string, number>;
  selfCardCount: number;
  cards: DealCard[];
  /** End of the whole gesture (last landing + landing pause). */
  endAt: number;
}

export type DealPhase = "intro" | "fade" | "dealing" | "pause";

export interface DealSnapshot {
  elapsed: number;
  phase: DealPhase;
  /** Cards whose flights have started (draw pile has ticked down). */
  started: number;
  /** Cards whose flights have landed. */
  landed: number;
  /** Draw pile count displayed right now. */
  drawCount: number;
  /** Flights currently in the air. */
  active: DealCard[];
  /** Viewer's landed slot indices. */
  landedSelfSlots: Set<number>;
  /** Viewer's slots still showing a faint empty-slot outline. */
  pendingSelfSlots: Set<number>;
  /** Landed card count per player (seat "N cards" + opponent stack). */
  landedByPlayer: Record<string, number>;
  allLanded: boolean;
}

type DealView = Pick<
  GameView,
  "youId" | "myGrid" | "players" | "drawPileCount"
>;

export interface DealScheduleOptions {
  reduced?: boolean;
  /**
   * Playback speed multiplier for the lab's slow-motion toggle (4 = 0.25×).
   * All schedule times (and the flight/fade lengths) are scaled by it.
   */
  timeScale?: number;
}

function clampTimeScale(timeScale: number): number {
  return Number.isFinite(timeScale) && timeScale > 0 ? timeScale : 1;
}

/**
 * Build the round-robin deal schedule for a fresh `GameView`.
 * Seats are dealt in seat order, one card each per round, mirroring
 * `deal()` in `src/game/deck.ts`.
 */
export function buildDealSchedule(
  view: DealView,
  options: DealScheduleOptions = {},
): DealSchedule {
  const timeScale = clampTimeScale(options.timeScale ?? 1);
  const reduced = options.reduced === true;
  const players = [...view.players].sort((a, b) => a.seat - b.seat);
  const cardCounts: Record<string, number> = {};
  for (const player of players) {
    cardCounts[player.id] =
      player.id === view.youId ? view.myGrid.length : player.cardCount;
  }

  const rawOrder: {
    playerId: string;
    cardIndex: number;
    cardId: string;
    self: boolean;
  }[] = [];
  const maxCards = Math.max(0, ...Object.values(cardCounts));
  for (let round = 0; round < maxCards; round += 1) {
    for (const player of players) {
      const count = cardCounts[player.id] ?? 0;
      if (round >= count) continue;
      const self = player.id === view.youId;
      const cardId = self
        ? (view.myGrid[round]?.cardId ?? `deal:self:${round}`)
        : `opp:${player.id}:${round}`;
      rawOrder.push({ playerId: player.id, cardIndex: round, cardId, self });
    }
  }

  const totalCards = rawOrder.length;
  const finalDrawCount = view.drawPileCount;
  const fullDeckCount = finalDrawCount + totalCards;

  const introMs = reduced ? 0 : DEAL_INTRO_MS * timeScale;
  const flightMs = reduced ? 0 : DEAL_FLIGHT_MS * timeScale;
  const endPauseMs = DEAL_END_PAUSE_MS * timeScale;
  const fadeMs = reduced ? DEAL_REDUCED_FADE_MS * timeScale : 0;
  const revealMs = DEAL_REVEAL_MS * timeScale;

  let staggerMs = 0;
  if (!reduced && totalCards > 1) {
    const spanBudget = Math.max(
      0,
      (DEAL_TOTAL_BUDGET_MS - DEAL_INTRO_MS - DEAL_FLIGHT_MS - DEAL_END_PAUSE_MS) *
        timeScale,
    );
    const rawBudget = spanBudget / (totalCards - 1);
    staggerMs = Math.floor(Math.min(DEAL_STAGGER_MS * timeScale, rawBudget));
  }

  const cards: DealCard[] = rawOrder.map((entry, index) => {
    if (reduced) {
      return {
        ...entry,
        key: `${entry.playerId}:${entry.cardIndex}`,
        startAt: 0,
        landAt: fadeMs,
      };
    }
    const startAt = introMs + index * staggerMs;
    return {
      ...entry,
      key: `${entry.playerId}:${entry.cardIndex}`,
      startAt,
      landAt: startAt + flightMs,
    };
  });

  const lastLanding = cards.reduce((max, card) => Math.max(max, card.landAt), 0);
  const endAt = reduced
    ? fadeMs + endPauseMs
    : Math.max(introMs, lastLanding) + endPauseMs;

  return {
    reduced,
    timeScale,
    introMs,
    flightMs,
    staggerMs,
    endPauseMs,
    revealMs,
    fadeMs,
    totalCards,
    fullDeckCount,
    finalDrawCount,
    cardCounts,
    selfCardCount: cardCounts[view.youId] ?? 0,
    cards,
    endAt,
  };
}

/**
 * Window in which the deal sound should play. It starts with the first card
 * flight (after the draw-pile intro) and ends with the whole deal gesture.
 * Reduced motion has no flights, so it spans the fade instead.
 */
export function dealSoundTiming(schedule: DealSchedule): {
  delayMs: number;
  durationMs: number;
} {
  if (schedule.reduced || schedule.cards.length === 0) {
    return { delayMs: 0, durationMs: schedule.endAt };
  }
  const firstFlight = schedule.cards.reduce(
    (earliest, card) => Math.min(earliest, card.startAt),
    Number.POSITIVE_INFINITY,
  );
  return {
    delayMs: firstFlight,
    durationMs: Math.max(0, schedule.endAt - firstFlight),
  };
}

/** Ordered timer instants at which the deal snapshot changes. */
export function dealEventTimes(schedule: DealSchedule): number[] {
  const times = new Set<number>([0, schedule.endAt]);
  if (schedule.reduced) {
    times.add(schedule.fadeMs);
  } else {
    for (const card of schedule.cards) {
      times.add(card.startAt);
      times.add(card.landAt);
    }
  }
  return [...times].filter((time) => time >= 0).sort((a, b) => a - b);
}

/** Derive the board's dealing display state at a given elapsed time. */
export function dealSnapshotAt(
  schedule: DealSchedule,
  elapsed: number,
): DealSnapshot {
  const time = Math.max(0, elapsed);
  const landedByPlayer: Record<string, number> = {};
  for (const playerId of Object.keys(schedule.cardCounts)) {
    landedByPlayer[playerId] = 0;
  }

  if (schedule.reduced) {
    const landedSelfSlots = new Set<number>();
    for (let index = 0; index < schedule.selfCardCount; index += 1) {
      landedSelfSlots.add(index);
    }
    for (const [playerId, count] of Object.entries(schedule.cardCounts)) {
      landedByPlayer[playerId] = count;
    }
    return {
      elapsed: time,
      phase: time < schedule.fadeMs ? "fade" : "pause",
      started: schedule.totalCards,
      landed: schedule.totalCards,
      drawCount: schedule.finalDrawCount,
      active: [],
      landedSelfSlots,
      pendingSelfSlots: new Set(),
      landedByPlayer,
      allLanded: true,
    };
  }

  let started = 0;
  let landed = 0;
  const active: DealCard[] = [];
  const landedSelfSlots = new Set<number>();

  for (const card of schedule.cards) {
    if (time >= card.startAt) started += 1;
    if (time >= card.landAt) {
      landed += 1;
      landedByPlayer[card.playerId] = (landedByPlayer[card.playerId] ?? 0) + 1;
      if (card.self) landedSelfSlots.add(card.cardIndex);
    } else if (time >= card.startAt) {
      active.push(card);
    }
  }

  const pendingSelfSlots = new Set<number>();
  for (let index = 0; index < schedule.selfCardCount; index += 1) {
    if (!landedSelfSlots.has(index)) pendingSelfSlots.add(index);
  }

  const allLanded = landed === schedule.totalCards;
  const phase: DealPhase =
    time < schedule.introMs ? "intro" : allLanded ? "pause" : "dealing";

  return {
    elapsed: time,
    phase,
    started,
    landed,
    drawCount: schedule.fullDeckCount - started,
    active,
    landedSelfSlots,
    pendingSelfSlots,
    landedByPlayer,
    allLanded,
  };
}

/**
 * A matching `GameView` for the deal's display frame: turns off the active
 * turn indicator, hides peek badges, zeros non-viewer counts, and swaps the
 * draw pile count for the ticking synthetic count. The viewer's grid keeps
 * its real card ids so slots hand off seamlessly when the deal completes.
 */
export function dealDisplayView(
  view: GameView,
  schedule: DealSchedule,
  snapshot: DealSnapshot,
): GameView {
  return {
    ...view,
    turnPlayerId: null,
    drawPileCount: snapshot.drawCount,
    discardPileCount: 0,
    discardTop: null,
    activePeeks: [],
    players: view.players.map((player) =>
      player.id === view.youId
        ? { ...player, cardCount: snapshot.landedSelfSlots.size }
        : {
            ...player,
            cardCount:
              snapshot.landedByPlayer[player.id] ??
              schedule.cardCounts[player.id] ??
              0,
          },
    ),
  };
}
