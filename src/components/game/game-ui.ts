import type { CardSize } from "@/components/card/CardBack";
import { REVEAL_MS } from "@/game/engine";
import type {
  GameEvent,
  GameView,
  Rank,
  Target,
} from "@/game/types";
import {
  UNKNOWN_NAME,
  messageId,
  type UiMessage,
} from "@/i18n/messages";

/**
 * Pure display helpers for the game board (plan §9).
 *
 * No rule logic lives here — the engine owns the rules. These functions turn
 * a `GameView` (and its events) into the strings and layout numbers the board
 * renders. They are all side-effect free so they can be unit-tested without
 * React.
 */

/* ------------------------------------------------------------------ */
/* timers                                                              */
/* ------------------------------------------------------------------ */

/**
 * Formats a remaining time as `m:ss`. Fractional seconds round **up** so a
 * running countdown never shows `0:00` before its deadline, and a negative
 * remainder clamps to zero — a countdown never reads a negative time.
 */
export function formatClock(remainingMs: number): string {
  const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

/** Seconds left on a deadline, rounded up, never negative. */
export function secondsLeft(deadlineAt: number, now: number): number {
  return Math.max(0, Math.ceil((deadlineAt - now) / 1000));
}

/* ------------------------------------------------------------------ */
/* grid layout                                                         */
/* ------------------------------------------------------------------ */

export interface GridSpec {
  size: CardSize;
  columns: number;
}

/**
 * The general grid rule (AGENTS "Card grid"): at most 4 rows × 5 columns,
 * `columns = ceil(cards / rows)` for the smallest row count that keeps the
 * column count in range. Cards wrap before they shrink.
 */
export function gridColumns(cardCount: number, maxColumns = 5): number {
  if (cardCount <= 0) return 1;
  const rows = Math.max(1, Math.ceil(cardCount / maxColumns));
  return Math.ceil(cardCount / rows);
}

/**
 * The player's own grid on mobile (AGENTS): ≤ 6 cards use L in 3 columns
 * (design 4:61 shows 2 rows × 3); 7–12 use M in 4 columns (design 4:187
 * shows 7 cards as 4 + 3); 13+ step down to S in 5 columns so a 20-card
 * grid still fits a 360 px screen. Short phones shift one step smaller —
 * see `compactMobileOwnGridSpec`.
 */
export function mobileOwnGridSpec(cardCount: number): GridSpec {
  if (cardCount <= 6) return { size: "L", columns: 3 };
  // 7–12 cards keep M in 4 columns; from 13 the grid steps down to S so a
  // full 20-card grid still fits a 360 px screen without page scroll.
  if (cardCount <= 12) return { size: "M", columns: 4 };
  return { size: "S", columns: 5 };
}

/**
 * The player's own grid on a short phone (360×640). One card step down from
 * `mobileOwnGridSpec` so the grid, the center piles and the action bar all
 * fit one screen without scrolling — cards wrap before they shrink, and the
 * column count still gives the grid its shape.
 */
export function compactMobileOwnGridSpec(cardCount: number): GridSpec {
  if (cardCount <= 6) return { size: "M", columns: 3 };
  return { size: "S", columns: 5 };
}

/**
 * The player's own grid on desktop (design 5:351): one row of L cards —
 * "your row" — wrapping into further rows only when the count outgrows the
 * rail. Cards never shrink to force a fit.
 */
export function desktopOwnGridSpec(cardCount: number): GridSpec {
  return { size: "L", columns: clamp(cardCount, 1, 6) };
}

/** Picks the own-hand grid spec for the active viewport size class. */
export function ownGridSpec(
  cardCount: number,
  desktop: boolean,
  compact: boolean,
): GridSpec {
  return desktop
    ? desktopOwnGridSpec(cardCount)
    : compact
      ? compactMobileOwnGridSpec(cardCount)
      : mobileOwnGridSpec(cardCount);
}

/** Gap between own-hand cards (px) for the active viewport size class. */
export function ownGridGap(desktop: boolean, compact: boolean): number {
  return desktop ? 12 : compact ? 6 : 8;
}

/** Opponent grids always use S cards (AGENTS). */
export function opponentGridSpec(cardCount: number): GridSpec {
  const rows = Math.max(1, Math.ceil(cardCount / 3));
  return { size: "S", columns: Math.max(1, Math.ceil(cardCount / rows)) };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/* ------------------------------------------------------------------ */
/* card + copy helpers                                                 */
/* ------------------------------------------------------------------ */

/**
 * The reconnect grace window (plan §4.1 / server): 60 seconds, then the seat
 * is forfeited. Mirrors the server constant so the UI counts down accurately
 * from `players[].disconnectedAt`.
 */
export const RECONNECT_GRACE_MS = 60_000;

/**
 * The design re-hides a peeked card after ~3 s (client-side only). The
 * server's reveal window stays 8 s (plan A5) and a value is never rendered
 * past `revealedUntil` — this constant only shortens the display.
 */
export const PEEK_DISPLAY_MS = 3_000;

/**
 * Whether a peeked card's face should still be displayed: the first
 * `PEEK_DISPLAY_MS` of the server's `REVEAL_MS` reveal window, and never
 * after the window itself closes. A client that learned a value mid-window
 * (a late reconnect) simply shows it for the remainder of the short display
 * window.
 */
export function isRevealDisplayed(revealedUntil: number, now: number): boolean {
  const remaining = revealedUntil - now;
  return remaining > REVEAL_MS - PEEK_DISPLAY_MS;
}

/**
 * The instant a live reveal's face re-hides. The server window starts at
 * `until - REVEAL_MS`; the client shows the face for `PEEK_DISPLAY_MS` of it.
 */
export function revealFaceHidesAt(revealedUntil: number): number {
  return revealedUntil - REVEAL_MS + PEEK_DISPLAY_MS;
}

/* ------------------------------------------------------------------ */
/* seat + headline descriptors                                         */
/* ------------------------------------------------------------------ */

function playerName(view: Pick<GameView, "players">, playerId: string): string {
  return (
    view.players.find((player) => player.id === playerId)?.name ?? UNKNOWN_NAME
  );
}

/** The one-line status under an opponent's name in a Seat. */
export function seatStatus(
  view: GameView,
  player: GameView["players"][number],
  now: number,
): UiMessage {
  if (!player.connected && player.disconnectedAt !== null) {
    const elapsed = Math.max(0, now - player.disconnectedAt);
    return {
      key: "Game.seat.reconnecting",
      values: { time: formatClock(RECONNECT_GRACE_MS - elapsed) },
    };
  }
  if (player.id === view.turnPlayerId && view.phase === "playing") {
    const deadline = view.deadlineAt;
    if (deadline !== null && deadline > now) {
      return {
        key: "Game.seat.theirTurnClock",
        values: { time: formatClock(deadline - now) },
      };
    }
    return { key: "Game.seat.theirTurn" };
  }
  return { key: "Game.seat.cards", values: { count: player.cardCount } };
}

export function isMyTurn(view: GameView): boolean {
  return view.turnPlayerId !== null && view.turnPlayerId === view.youId;
}

/** The big headline in the header. */
export function boardHeadline(view: GameView): UiMessage {
  if (view.phase === "over") return { key: "Game.headline.gameOver" };
  const mine = isMyTurn(view);
  const turnPlayer = view.players.find((player) => player.id === view.turnPlayerId);
  switch (view.stepKind) {
    case "setupPeek":
      return { key: mine ? "Game.headline.peekMine" : "Game.headline.peeking" };
    case "turnStart":
    case "awaitChoice":
      if (mine) return { key: "Game.headline.yourTurn" };
      if (view.stepKind === "awaitChoice" && turnPlayer) {
        return { key: "Game.headline.choosing", values: { name: turnPlayer.name } };
      }
      return turnPlayer
        ? { key: "Game.headline.turn", values: { name: turnPlayer.name } }
        : { key: "Game.headline.dealing" };
    case "matchWindow":
      return { key: "Game.headline.matchWindow" };
    case "awaitPeek":
      return {
        key:
          view.myPeekTokens > 0
            ? "Game.headline.peekMine"
            : "Game.headline.peekWindow",
      };
    case "awaitQueenSwap": {
      if (view.queenResolverId === view.youId) {
        return { key: "Game.headline.swapOwn" };
      }
      const resolver = view.players.find(
        (player) => player.id === view.queenResolverId,
      );
      return resolver
        ? { key: "Game.headline.maySwap", values: { name: resolver.name } }
        : { key: "Game.headline.queenSwap" };
    }
    default:
      return { key: "Game.headline.gameOver" };
  }
}

/* ------------------------------------------------------------------ */
/* queen-swap target validation                                        */
/* ------------------------------------------------------------------ */

export function isSameSlot(a: Target, b: Target): boolean {
  return a.playerId === b.playerId && a.cardIndex === b.cardIndex;
}

/**
 * Whether `target` may be picked as the second queen-swap card after
 * `picked`. Any two distinct slots across any grids — including two slots of
 * one grid (plan A9). Only picking the same slot twice is invalid.
 */
export function canPickQueenTarget(
  picked: Target | null,
  target: Target,
): boolean {
  if (!picked) return true;
  return !isSameSlot(picked, target);
}

/* ------------------------------------------------------------------ */
/* event copy                                                          */
/* ------------------------------------------------------------------ */

/**
 * One short sentence per event, for the toasts and the desktop "Latest"
 * feed. A wrong burn **never** names the burned card — the event carries
 * `rank: null` on purpose (plan gotcha 17) and this descriptor must not
 * infer it. The descriptor keeps raw names/ranks; translation happens at
 * render time so language switches retranslate visible history.
 */
export function describeGameEvent(
  event: GameEvent,
  view: Pick<GameView, "players">,
): UiMessage | null {
  const nameOf = (playerId: string): string => playerName(view, playerId);

  switch (event.type) {
    case "playerJoined":
      return { key: "Game.event.playerJoined", values: { name: event.name } };
    case "playerLeft":
      return { key: "Game.event.playerLeft", values: { name: nameOf(event.playerId) } };
    case "gameStarted":
      return { key: "Game.event.gameStarted" };
    case "cardDrawn":
      return { key: "Game.event.drew", values: { name: nameOf(event.playerId) } };
    case "cardDiscarded":
      if (event.rank === "J") {
        return { key: "Game.event.discardedJack", values: { name: nameOf(event.playerId) } };
      }
      return {
        key: "Game.event.discarded",
        values: { name: nameOf(event.playerId), rank: event.rank },
      };
    case "burned":
      if (event.correct && event.rank !== null) {
        if (event.rank === "J") {
          return { key: "Game.event.matchedJack", values: { name: nameOf(event.playerId) } };
        }
        return {
          key: "Game.event.matched",
          values: { name: nameOf(event.playerId), rank: event.rank },
        };
      }
      return event.penalty
        ? { key: "Game.event.wrongBurn", values: { name: nameOf(event.playerId) } }
        : { key: "Game.event.wrongBurnNoPenalty", values: { name: nameOf(event.playerId) } };
    case "penaltyAdded":
      return null;
    case "abilityGranted":
      return event.kind === "queen"
        ? { key: "Game.event.queenGained", values: { name: nameOf(event.playerId) } }
        : null;
    case "peeked":
    case "matchWindowClosed":
    case "turnPassed":
      return null;
    case "matchDone":
      return event.reason === "system"
        ? { key: "Game.event.outForWindow", values: { name: nameOf(event.playerId) } }
        : { key: "Game.event.finishedMatching", values: { name: nameOf(event.playerId) } };
    case "queenSwapped":
      return { key: "Game.event.swapped", values: { name: nameOf(event.a.playerId) } };
    case "dutchCalled":
      return { key: "Game.event.calledDutch", values: { name: nameOf(event.playerId) } };
    case "gameOver":
      return { key: "Game.event.gameOver" };
    default:
      return null;
  }
}

/** The sentence under the match banner. A wrong burn stays unnamed. */
export function matchBannerBody(
  view: GameView,
  discardedBy: string,
  discardedRank: Rank,
): UiMessage {
  const mine = isMyTurn(view);
  const match = view.myMatch;

  if (match) {
    if (match.done) {
      return { key: "Game.match.body.done" };
    }
    if (match.last === "wrong") {
      return { key: "Game.match.body.wrong" };
    }
    if (match.last === "correct") {
      return {
        key: "Game.match.body.correct",
        values: { rank: discardedRank },
      };
    }
  }

  if (mine) {
    return {
      key: "Game.match.body.mine",
      values: { rank: discardedRank },
    };
  }
  return {
    key: "Game.match.body.other",
    values: { name: discardedBy, rank: discardedRank },
  };
}

/** "2/4 done" and, when detailed, the pending names formatted as a list. */
export function matchProgress(view: GameView, detailed = false): UiMessage | null {
  const window = view.matchWindow;
  if (!window) return null;
  const done = window.done.length;
  if (!detailed) {
    return { key: "Game.match.progress", values: { done, total: window.total } };
  }
  const names = window.pending
    .map((id) => view.players.find((player) => player.id === id)?.name)
    .filter((name): name is string => Boolean(name));
  return names.length > 0
    ? {
        key: "Game.match.progressWaiting",
        values: { done, total: window.total, names },
      }
    : { key: "Game.match.progress", values: { done, total: window.total } };
}

/** Slots on `playerId`'s grid that someone is peeking right now. */
export function peekSlotsFor(view: GameView, playerId: string): Set<number> {
  const slots = new Set<number>();
  for (const peek of view.activePeeks) {
    if (peek.targetPlayerId === playerId) slots.add(peek.cardIndex);
  }
  return slots;
}

/** The short badge for a seat that is peeking: "peeking card 3". */
export function peekBadgeFor(view: GameView, playerId: string): UiMessage | null {
  const peek = view.activePeeks.find((entry) => entry.playerId === playerId);
  return peek
    ? { key: "Game.peek.badge", values: { index: peek.cardIndex + 1 } }
    : null;
}

/** Feedback line for the viewer's own wrong burn — never names the card. */
export function wrongBurnCopy(): UiMessage {
  return { key: "Game.match.wrongHint" };
}

/**
 * The match banner's feedback derives from the view's private attempt counts
 * (never local event flags), so it always describes the latest attempt and
 * clears when the next one lands.
 */
export function matchFeedbackFor(view: GameView): "none" | "wrong" | "correct" {
  const match = view.myMatch;
  if (!match || match.done) return "none";
  if (match.last === "wrong") return "wrong";
  if (match.last === "correct") return "correct";
  return "none";
}

/** The hint beside "Your cards" for the viewer's current interaction state. */
export function ownCardsHint(
  view: GameView,
  mine: boolean,
  queenResolver: boolean,
): UiMessage | null {
  switch (view.stepKind) {
    case "setupPeek":
      return { key: "Game.hint.tapToPeek" };
    case "awaitChoice":
      if (!mine) return null;
      return {
        key:
          view.selectedIndex !== null
            ? "Game.hint.selected"
            : "Game.hint.tapToSwap",
      };
    case "matchWindow": {
      if (view.myMatch?.done) return { key: "Game.hint.noMatchWaiting" };
      if (!view.canBurn) return null;
      if (view.myMatch?.last === "wrong") return { key: "Game.hint.wrong" };
      if (view.myMatch?.last === "correct") return { key: "Game.hint.matched" };
      return {
        key: "Game.hint.tapRank",
        values: { rank: view.matchWindow?.rank ?? "A" },
      };
    }
    case "awaitPeek":
      return view.myPeekTokens > 0 ? { key: "Game.hint.tapToPeek" } : null;
    case "awaitQueenSwap":
      return queenResolver ? { key: "Game.hint.pickTwo" } : null;
    default:
      return null;
  }
}

/** Copy for the compact queen-swap bar. */
export function queenSwapCopy(
  view: GameView,
  picks: Target[],
): UiMessage | null {
  if (view.stepKind !== "awaitQueenSwap") return null;
  if (view.queenResolverId === view.youId) {
    if (picks.length === 0) return { key: "Game.queen.pickPrompt" };
    if (picks.length === 1) return { key: "Game.queen.pickSecond" };
    return { key: "Game.queen.pickedBoth" };
  }
  const resolver = view.players.find((player) => player.id === view.queenResolverId);
  return resolver
    ? { key: "Game.queen.waiting", values: { name: resolver.name } }
    : null;
}

/**
 * What to do / what is happening in the compact status strip. The match
 * window has its own banner (`matchBannerBody`), so this returns null there.
 */
export function statusCopy(
  view: GameView,
  queenPicks: Target[],
): UiMessage | null {
  const mine = isMyTurn(view);
  const turnPlayer = view.players.find((player) => player.id === view.turnPlayerId);

  switch (view.stepKind) {
    case "setupPeek":
      return mine || view.myPeekTokens > 0
        ? { key: "Game.status.setupPeekMine" }
        : { key: "Game.status.setupPeekOthers" };
    case "turnStart":
      if (mine) {
        return { key: view.canDutchCall ? "Game.status.turnDutch" : "Game.status.turnDraw" };
      }
      return turnPlayer
        ? { key: "Game.status.waiting", values: { name: turnPlayer.name } }
        : { key: "Game.status.waitingPlayer" };
    case "awaitChoice": {
      if (!mine) {
        return turnPlayer
          ? { key: "Game.status.choosing", values: { name: turnPlayer.name } }
          : null;
      }
      if (!view.drawnCard) return null;
      return view.selectedIndex === null
        ? {
            key: "Game.status.drawnNoSelection",
            values: { rank: view.drawnCard.rank, suit: view.drawnCard.suit },
          }
        : { key: "Game.status.drawnSelected" };
    }
    case "matchWindow":
      return null;
    case "awaitPeek":
      return view.myPeekTokens > 0
        ? { key: "Game.status.peekMine", values: { count: view.myPeekTokens } }
        : { key: "Game.status.peekWaiting" };
    case "awaitQueenSwap":
      return queenSwapCopy(view, queenPicks);
    default:
      return null;
  }
}

/**
 * The large table announcement: shown when the viewer enters the setup peek
 * or a peek phase they have tokens for, whenever the queen-swap phase starts,
 * and when the game finishes. The overlay itself is non-modal and
 * auto-dismisses; this helper only decides when it is relevant and what it
 * says.
 */
export function tableAnnouncementFor(
  view: GameView,
): { title: UiMessage; detail: UiMessage } | null {
  if (view.phase === "over") {
    return {
      title: { key: "Game.announce.gameOverTitle" },
      detail: gameOverAnnouncementDetail(view.result),
    };
  }
  if (view.phase !== "playing") return null;
  if (view.stepKind === "setupPeek") {
    return {
      title: { key: "Game.announce.gameOnTitle" },
      detail: { key: "Game.announce.peekDetail", values: { count: view.myPeekTokens || 1 } },
    };
  }
  if (view.stepKind === "awaitPeek" && view.myPeekTokens > 0) {
    return {
      title: { key: "Game.announce.peekTitle" },
      detail: { key: "Game.announce.peekDetail", values: { count: view.myPeekTokens } },
    };
  }
  if (view.stepKind === "turnStart" && view.turnPlayerId !== null) {
    const mine = view.turnPlayerId === view.youId;
    const turnPlayer = view.players.find(
      (player) => player.id === view.turnPlayerId,
    );
    return {
      title: turnPlayer
        ? { key: "Game.announce.turnTitle", values: { name: turnPlayer.name } }
        : { key: "Game.announce.nextTurn" },
      detail: mine
        ? {
            key: view.canDutchCall
              ? "Game.announce.turnMineDutch"
              : "Game.announce.turnMineDraw",
          }
        : turnPlayer
          ? { key: "Game.announce.turnWait", values: { name: turnPlayer.name } }
          : { key: "Game.announce.turnWaitDraw" },
    };
  }
  if (view.stepKind === "awaitQueenSwap") {
    const resolver = view.players.find(
      (player) => player.id === view.queenResolverId,
    );
    if (view.queenResolverId === view.youId) {
      return {
        title: { key: "Game.announce.swapYouTitle" },
        detail: { key: "Game.announce.swapYouDetail" },
      };
    }
    return {
      title: resolver
        ? { key: "Game.announce.swapTitle", values: { name: resolver.name } }
        : { key: "Game.announce.swapDefaultTitle" },
      detail: resolver
        ? { key: "Game.announce.swapDetail", values: { name: resolver.name } }
        : { key: "Game.announce.swapDefaultDetail" },
    };
  }
  return null;
}

function gameOverAnnouncementDetail(standings: GameView["result"]): UiMessage {
  const rows = standings ?? [];
  const winners = rows.filter((standing) => standing.isWinner);
  if (winners.length === 0) return { key: "Game.announce.gameOverCheck" };
  const lowest = Math.min(...winners.map((winner) => winner.total));
  if (winners.length === 1) {
    const winner = winners[0]!;
    return winner.wonOutright
      ? { key: "Game.announce.gameOverInstant", values: { name: winner.name } }
      : {
          key: "Game.announce.gameOverLowest",
          values: { name: winner.name, points: lowest },
        };
  }
  return {
    key: "Game.announce.gameOverTie",
    values: { names: winners.map((winner) => winner.name), points: lowest },
  };
}

/** A transient toast row; `count` collapses duplicates within the dedupe window. */
export interface ToastItem {
  id: number;
  message: UiMessage;
  tone: "neutral" | "success" | "danger";
  count: number;
  /** Wall-clock arrival time, only used by `mergeToast`. */
  at: number;
}

/**
 * Add a toast to a short stack. Repeated identical messages within
 * `windowMs` collapse into the previous row (incrementing its count and
 * resetting its id so the auto-dismiss timer restarts); at most `max` rows
 * stay visible.
 */
export function mergeToast(
  items: ToastItem[],
  next: ToastItem,
  options: { windowMs?: number; max?: number } = {},
): ToastItem[] {
  const windowMs = options.windowMs ?? 1_000;
  const max = options.max ?? 2;
  const last = items[items.length - 1];
  if (
    last &&
    messageId(last.message) === messageId(next.message) &&
    last.tone === next.tone &&
    next.at - last.at <= windowMs
  ) {
    return [...items.slice(0, -1), { ...next, count: last.count + 1 }];
  }
  return [...items, next].slice(-Math.max(1, max));
}

/** Whether a game event is good news for the success tone. */
export function eventTone(event: GameEvent): ToastItem["tone"] {
  if (event.type === "burned" && event.correct) return "success";
  return "neutral";
}
