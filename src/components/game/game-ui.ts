import type { CardSize } from "@/components/card/CardBack";
import { REVEAL_MS } from "@/game/engine";
import type {
  GameEvent,
  GameView,
  Rank,
  Suit,
  Target,
} from "@/game/types";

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

const SUIT_NAMES: Record<Suit, string> = {
  S: "spades",
  H: "hearts",
  D: "diamonds",
  C: "clubs",
};

const RANK_LABELS: Record<Rank, string> = {
  A: "Ace",
  "2": "2",
  "3": "3",
  "4": "4",
  "5": "5",
  "6": "6",
  "7": "7",
  "8": "8",
  "9": "9",
  "10": "10",
  J: "Jack",
  Q: "Queen",
  K: "King",
};

/** "7", "Jack", "Queen" … — the spoken form used in sentence copy. */
export function rankLabel(rank: Rank): string {
  return RANK_LABELS[rank];
}

/** "9 of hearts" — used for the drawn-card sentence and results. */
export function cardName(rank: Rank, suit: Suit): string {
  return `${RANK_LABELS[rank]} of ${SUIT_NAMES[suit]}`;
}

/** "a 9" / "a Jack" — the article form used in event copy. */
export function rankArticle(rank: Rank): string {
  return `a ${RANK_LABELS[rank]}`;
}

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
/* seat + headline copy                                                */
/* ------------------------------------------------------------------ */

/** The one-line status under an opponent's name in a Seat. */
export function seatStatus(
  view: GameView,
  player: GameView["players"][number],
  now: number,
): string {
  if (!player.connected && player.disconnectedAt !== null) {
    const elapsed = Math.max(0, now - player.disconnectedAt);
    return `Reconnecting ${formatClock(RECONNECT_GRACE_MS - elapsed)}`;
  }
  if (player.id === view.turnPlayerId && view.phase === "playing") {
    const deadline = view.deadlineAt;
    if (deadline !== null && deadline > now) {
      return `Their turn · ${formatClock(deadline - now)}`;
    }
    return "Their turn";
  }
  return `${player.cardCount} ${player.cardCount === 1 ? "card" : "cards"}`;
}

export function isMyTurn(view: GameView): boolean {
  return view.turnPlayerId !== null && view.turnPlayerId === view.youId;
}

/** The big headline in the header / turn panel. */
export function boardHeadline(view: GameView): string {
  if (view.phase === "over") return "Game over";
  const mine = isMyTurn(view);
  const turnPlayer = view.players.find((player) => player.id === view.turnPlayerId);
  switch (view.stepKind) {
    case "setupPeek":
      return mine ? "Peek at one of your cards" : "Peeking at their cards";
    case "turnStart":
    case "awaitChoice":
      if (mine) return "Your turn";
      if (view.stepKind === "awaitChoice" && turnPlayer) {
        return `${turnPlayer.name} is choosing`;
      }
      return turnPlayer ? `${turnPlayer.name}'s turn` : "Dealing…";
    case "matchWindow":
      return "Match window";
    case "awaitPeek":
      return view.myPeekTokens > 0 ? "Peek at one of your cards" : "Peek window";
    case "awaitQueenSwap": {
      if (view.queenResolverId === view.youId) return "Swap two cards";
      const resolver = view.players.find(
        (player) => player.id === view.queenResolverId,
      );
      return resolver ? `${resolver.name} may swap two cards` : "Queen swap";
    }
    default:
      return "Game over";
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
 * `rank: null` on purpose (plan gotcha 17) and this copy must not infer it.
 */
export function describeGameEvent(
  event: GameEvent,
  view: Pick<GameView, "players">,
): string | null {
  const nameOf = (playerId: string): string =>
    view.players.find((player) => player.id === playerId)?.name ?? "Someone";

  switch (event.type) {
    case "playerJoined":
      return `${event.name} joined the table`;
    case "playerLeft":
      return `${nameOf(event.playerId)} left the table`;
    case "gameStarted":
      return "The game has started";
    case "cardDrawn":
      return `${nameOf(event.playerId)} drew a card`;
    case "cardDiscarded":
      if (event.rank === "J") {
        return `${nameOf(event.playerId)} discarded a Jack — everyone can peek when the window closes`;
      }
      return `${nameOf(event.playerId)} discarded ${rankArticle(event.rank)}`;
    case "burned":
      // A correct burn names the rank (the card is face-up on the discard
      // pile, so it is public). A wrong burn must stay unnamed — the card
      // went back face down and nobody may learn its value.
      if (event.correct && event.rank !== null) {
        if (event.rank === "J") {
          return `${nameOf(event.playerId)} matched a Jack — everyone can peek when the window closes`;
        }
        return `${nameOf(event.playerId)} matched ${rankArticle(event.rank)} and discarded it`;
      }
      return event.penalty
        ? `${nameOf(event.playerId)} burned the wrong card`
        : `${nameOf(event.playerId)} burned the wrong card — no penalty card`;
    case "penaltyAdded":
      // Covered by the wrong-burn copy; a second toast would be noise.
      return null;
    case "abilityGranted":
      // A Jack emits one event per player; the discard/burn copy above
      // announces it once, so only the queen needs its own toast.
      return event.kind === "queen"
        ? `${nameOf(event.playerId)} gained a queen swap`
        : null;
    case "peeked":
      // Peek metadata drives the slot glow/badge; toasting every peek would
      // flood the table (setup emits one event per player).
      return null;
    case "matchDone":
      return event.reason === "system"
        ? `${nameOf(event.playerId)} is out for this match window`
        : `${nameOf(event.playerId)} finished matching`;
    case "matchWindowClosed":
      return null;
    case "queenSwapped":
      return `${nameOf(event.a.playerId)} swapped two cards`;
    case "dutchCalled":
      return `${nameOf(event.playerId)} called Dutch`;
    case "turnPassed":
      return null;
    case "gameOver":
      return "Game over";
    default:
      return null;
  }
}

/**
 * The sentence under the match banner. Same rule as above: a wrong burn is
 * described without the card's rank.
 */
export function matchBannerBody(
  view: GameView,
  discardedBy: string,
  discardedRank: Rank,
): string {
  const mine = isMyTurn(view);
  const pending = view.matchWindow?.pending.length ?? 0;
  const waiting =
    pending > 0
      ? `${pending} ${pending === 1 ? "player is" : "players are"} still deciding.`
      : "";
  const match = view.myMatch;
  const withWaiting = (sentence: string): string =>
    waiting ? `${sentence} ${waiting}` : sentence;

  if (match) {
    if (match.done) {
      return withWaiting("No match for you.");
    }
    if (match.last === "wrong") {
      return withWaiting(
        "Wrong guess — tap another card to try again, or choose No match.",
      );
    }
    if (match.last === "correct") {
      return withWaiting(
        `You matched ${rankArticle(discardedRank)}. Tap another matching card to burn it, or choose No match.`,
      );
    }
  }

  if (mine) {
    return `You discarded ${rankArticle(discardedRank)}. Tap a matching card to burn it, or choose No match.`;
  }
  return `${discardedBy} discarded ${rankArticle(discardedRank)}. Burn a matching card, or choose No match.`;
}

/**
 * "2/4 done" (plus the pending names when `detailed` is true, as on desktop) —
 * the match window's progress.
 */
export function matchProgress(view: GameView, detailed = false): string | null {
  const window = view.matchWindow;
  if (!window) return null;
  const done = window.done.length;
  const base = `${done}/${window.total} done`;
  if (!detailed) return base;
  const names = window.pending
    .map((id) => view.players.find((player) => player.id === id)?.name)
    .filter((name): name is string => Boolean(name));
  return names.length > 0 ? `${base} · waiting for ${names.join(", ")}` : base;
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
export function peekBadgeFor(view: GameView, playerId: string): string | null {
  const peek = view.activePeeks.find((entry) => entry.playerId === playerId);
  return peek ? `peeking card ${peek.cardIndex + 1}` : null;
}

/** Feedback line for the viewer's own wrong burn — never names the card. */
export function wrongBurnCopy(): string {
  return "Wrong guess — tap another card to try again";
}

/** Name + points under the focused drawn card, e.g. "4 of hearts, 4 points". */
export function drawnCardSummary(
  rank: Rank,
  suit: Suit,
  value: number,
): string {
  return `${cardName(rank, suit)}, ${value} point${value === 1 ? "" : "s"}`;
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
): string | null {
  switch (view.stepKind) {
    case "setupPeek":
      return "Tap a card to peek at it";
    case "awaitChoice":
      return mine
        ? view.selectedIndex !== null
          ? "Card selected — swap with it or discard the drawn card"
          : "Tap a card to swap with the drawn card"
        : null;
    case "matchWindow": {
      if (view.myMatch?.done) return "No match — waiting for the others";
      if (!view.canBurn) return null;
      if (view.myMatch?.last === "wrong") {
        return "Wrong guess — tap another card to try again";
      }
      if (view.myMatch?.last === "correct") {
        return "Matched! Tap another matching card or choose No match";
      }
      return `Tap a card you think matches the ${view.matchWindow?.rank ?? ""}`;
    }
    case "awaitPeek":
      return view.myPeekTokens > 0 ? "Tap a card to peek at it" : null;
    case "awaitQueenSwap":
      return queenResolver ? "Pick any two cards" : null;
    default:
      return null;
  }
}

/** Copy for the compact queen-swap bar. */
export function queenSwapCopy(view: GameView, picks: Target[]): string | null {
  if (view.stepKind !== "awaitQueenSwap") return null;
  if (view.queenResolverId === view.youId) {
    if (picks.length === 0) {
      return "Pick any two cards — your grid or anyone else's — to swap them.";
    }
    if (picks.length === 1) return "Pick the second card.";
    return "Both cards picked. Swap them, or skip.";
  }
  const resolver = view.players.find((player) => player.id === view.queenResolverId);
  return resolver ? `Waiting for ${resolver.name} to swap two cards…` : null;
}

/**
 * What to do / what is happening in the compact status strip. The match
 * window has its own banner (`matchBannerBody`), so this returns null there.
 */
export function statusCopy(view: GameView, queenPicks: Target[]): string | null {
  const mine = isMyTurn(view);
  const turnPlayer = view.players.find((player) => player.id === view.turnPlayerId);

  switch (view.stepKind) {
    case "setupPeek":
      return mine || view.myPeekTokens > 0
        ? "Tap one of your cards to peek at it."
        : "Everyone is peeking at one card.";
    case "turnStart":
      if (mine) {
        return view.canDutchCall
          ? "Tap the draw pile, or call Dutch to end the round."
          : "Tap the draw pile.";
      }
      return turnPlayer ? `Waiting for ${turnPlayer.name}…` : "Waiting for a player…";
    case "awaitChoice": {
      if (!mine) {
        return turnPlayer ? `${turnPlayer.name} is choosing…` : null;
      }
      if (!view.drawnCard) return null;
      const name = cardName(view.drawnCard.rank, view.drawnCard.suit);
      return view.selectedIndex === null
        ? `You drew the ${name}. Tap a card to swap, or discard it.`
        : "Card selected. Swap with it, tap it again to clear, or discard the drawn card.";
    }
    case "matchWindow":
      return null;
    case "awaitPeek":
      return view.myPeekTokens > 0
        ? `Peek at ${view.myPeekTokens === 1 ? "one of your cards" : `${view.myPeekTokens} of your cards`}.`
        : "Peek window — waiting for the others.";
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
 *
 * The peek copy always states how many cards may be peeked, because Jack
 * tokens stack: two discarded Jacks before the phase opens mean two cards.
 * The swap copy names the player, because a turn can hold more than one
 * queen token and each holder resolves their own swap in sequence.
 */
export function tableAnnouncementFor(
  view: GameView,
): { title: string; detail: string } | null {
  if (view.phase === "over") {
    return { title: "Game over!", detail: gameOverAnnouncementDetail(view.result) };
  }
  if (view.phase !== "playing") return null;
  if (view.stepKind === "setupPeek") {
    return {
      title: "Game on!",
      detail: peekDetail(view.myPeekTokens || 1),
    };
  }
  if (view.stepKind === "awaitPeek" && view.myPeekTokens > 0) {
    return { title: "Everyone can peek!", detail: peekDetail(view.myPeekTokens) };
  }
  if (view.stepKind === "turnStart" && view.turnPlayerId !== null) {
    const mine = view.turnPlayerId === view.youId;
    const turnPlayer = view.players.find(
      (player) => player.id === view.turnPlayerId,
    );
    return {
      title: turnPlayer ? `${turnPlayer.name}'s turn` : "Next turn",
      detail: mine
        ? view.canDutchCall
          ? "Tap the draw pile — or call Dutch."
          : "Tap the draw pile to draw."
        : turnPlayer
          ? `Wait for ${turnPlayer.name} to draw.`
          : "Waiting for the next draw.",
    };
  }
  if (view.stepKind === "awaitQueenSwap") {
    const resolver = view.players.find(
      (player) => player.id === view.queenResolverId,
    );
    if (view.queenResolverId === view.youId) {
      return {
        title: "You call swap!",
        detail: "Pick any two cards on the table.",
      };
    }
    return {
      title: resolver ? `${resolver.name} calls swap!` : "Swap two cards!",
      detail: resolver
        ? `${resolver.name} can swap any two cards.`
        : "Pick any two cards on the table.",
    };
  }
  return null;
}

function gameOverAnnouncementDetail(standings: GameView["result"]): string {
  const rows = standings ?? [];
  const winners = rows.filter((standing) => standing.isWinner);
  if (winners.length === 0) return "Check the final standings.";
  const lowest = Math.min(...winners.map((winner) => winner.total));
  const points = `${lowest} point${lowest === 1 ? "" : "s"}`;
  if (winners.length === 1) {
    const winner = winners[0]!;
    return winner.wonOutright
      ? `${winner.name} emptied their grid — instant win.`
      : `${winner.name} wins — lowest total ${points}.`;
  }
  const names = winners.map((winner) => winner.name).join(" & ");
  return `${names} tie for the win — ${points}.`;
}

function peekDetail(tokens: number): string {
  return tokens === 1
    ? "Peek at 1 card — tap one of yours."
    : `Peek at ${tokens} cards — tap each one.`;
}

/** A transient toast row; `count` collapses duplicates within the dedupe window. */
export interface ToastItem {
  id: number;
  message: string;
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
    last.message === next.message &&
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
