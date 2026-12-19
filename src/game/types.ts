import type { GameError } from "./errors";

export type Suit = "S" | "H" | "D" | "C";
export type Rank =
  | "A"
  | "2"
  | "3"
  | "4"
  | "5"
  | "6"
  | "7"
  | "8"
  | "9"
  | "10"
  | "J"
  | "Q"
  | "K";

export interface Card {
  id: string; // globally unique across decks: "d0-H-A" — server-only, reveals the value
  deck: number; // deck index, 0..deckCount-1
  suit: Suit;
  rank: Rank;
  /**
   * Opaque per-deal public identity (Phase 8). Minted from the RNG after the
   * deal shuffle, independent of the card's rank/suit/deck, and carried with
   * the card as it moves between piles, hands and slots. This is the only
   * card identity that may cross `projectView` — safe for layout ids, DOM
   * keys and animation bookkeeping. Empty until the engine stamps it at
   * game start; `buildDeck` cannot know the deal.
   */
  publicId: string;
}

export type CardId = string;
export type PlayerId = string;

/**
 * Plan A25: the largest grid a seat can ever hold (three decks' worth of
 * cards). The 20-card deal cap is a setting; repeated wrong-match penalties
 * can grow a grid past it during play, so protocol bounds use this number.
 */
export const MAX_GRID_CARDS = 52 * 3;

export type DifficultyPreset =
  | "easy"
  | "normal"
  | "tricky"
  | "hard"
  | "memorizer";

export interface GameSettings {
  cardsPerPlayer: number; // 1..20
  deckCount: number; // 1..3
  preset: DifficultyPreset | "custom";
}

export interface PlayerState {
  id: PlayerId;
  name: string;
  seat: number; // 0-based join order = turn order
  isHost: boolean;
  connected: boolean;
  grid: Card[]; // TRUTH. Never leaves the server unprojected.
  /**
   * Monotonic optimistic-concurrency token for the grid (plan A23). Bumped on
   * every grid mutation, so a tap based on an old grid is refused even when a
   * correct burn and a penalty happen to restore the old card count.
   */
  gridVersion: number;
  peekTokens: number; // unused "reveal one of my own cards" grants
  queenTokens: number; // unused "cross-grid swap" grants
  disconnectedAt: number | null;
}

export type Step =
  | { kind: "lobby" }
  | { kind: "setupPeek"; deadlineAt: number | null }
  | { kind: "turnStart" }
  | { kind: "awaitChoice"; drawn: Card; deadlineAt: number; selectedIndex: number | null }
  | { kind: "matchWindow"; rank: Rank; deadlineAt: number }
  | { kind: "awaitPeek"; deadlineAt: number | null }
  | { kind: "awaitQueenSwap"; deadlineAt: number | null; resolverId: PlayerId | null }
  | { kind: "gameOver" };

/**
 * One match attempt in an open window (plan A17/A21). Correct and wrong
 * attempts both leave the player eligible to try again; only signalling
 * "No match" (`matchDoneBy`) ends their window.
 */
export interface MatchAttempt {
  playerId: PlayerId;
  cardIndex: number;
  correct: boolean;
  /** True only when a penalty card was actually drawn (the pile was not empty). */
  penalty: boolean;
}

export interface GameState {
  phase: "lobby" | "playing" | "over";
  step: Step;
  settings: GameSettings;
  players: PlayerState[];
  turnIndex: number; // index into players[] of the active player
  drawPile: Card[]; // center pile; index 0 = top
  discardPile: Card[]; // last element = top
  dutchCallerId: PlayerId | null;
  /** Players who have irreversibly finished matching in the open window. */
  matchDoneBy: PlayerId[];
  /** Every attempt in the open window, in server-applied order. */
  matchAttempts: MatchAttempt[];
  reveals: Reveal[]; // time-limited card reveals (see §4.4)
  batchPeeks: BatchPeek[]; // cards peeked in the current ability batch
  rngSeed: number;
  rngState: number;
  startedAt: number;
  result: Standing[] | null;
}

export interface BatchPeek {
  playerId: PlayerId;
  cardIndex: number;
}

export type RevealKind = "setup" | "jack" | "wrongMatch";

export interface Reveal {
  playerId: PlayerId;
  cardIndex: number;
  cardId: CardId; // the revealed card itself — a reveal dies if the slot changes
  until: number; // absolute ms; server stops serving the value after this
  kind: RevealKind;
}

export interface Standing {
  playerId: PlayerId;
  name: string;
  total: number;
  cardCount: number;
  grid: { cardId: string; rank: Rank; suit: Suit; value: number }[];
  isWinner: boolean;
  wonOutright: boolean; // emptied their grid → instant win
}

export interface Target {
  playerId: PlayerId;
  cardIndex: number;
}

export type Action =
  | { type: "startGame" }
  | { type: "peek"; cardIndex: number }
  | { type: "selectCard"; cardIndex: number }
  | { type: "clearSelection" }
  | { type: "draw" }
  | { type: "discardDrawn" }
  | { type: "swapDrawn"; cardIndex: number; gridVersion: number }
  | { type: "burn"; cardIndex: number; gridVersion: number }
  | { type: "finishMatching" }
  | { type: "dutchCall" }
  | { type: "queenSwap"; a: Target; b: Target }
  | { type: "declineQueen" };

export type GameEvent =
  | { type: "playerJoined"; playerId: PlayerId; name: string }
  | { type: "playerLeft"; playerId: PlayerId }
  | { type: "gameStarted" }
  | { type: "cardDrawn"; playerId: PlayerId }
  // `cardIndex` is the swapped-out slot, or null when the drawn card itself
  // was discarded. Public either way — the discarded card is face-up.
  | { type: "cardDiscarded"; playerId: PlayerId; rank: Rank; suit: Suit; cardIndex: number | null }
  // `rank` is only disclosed for a correct burn: that card goes face-up on
  // the discard pile, so it is public. A wrong burn returns the card
  // face-down to its slot and the event carries `rank: null`. The burner
  // alone gets a short private reveal (kind "wrongMatch"); no other client
  // learns the card's identity. `penalty` is true only when a penalty card
  // was actually drawn (the center pile was not empty).
  | {
      type: "burned";
      playerId: PlayerId;
      rank: Rank | null;
      correct: boolean;
      cardIndex: number;
      penalty: boolean;
    }
  | { type: "penaltyAdded"; playerId: PlayerId }
  | { type: "abilityGranted"; kind: "jack" | "queen"; playerId: PlayerId }
  | { type: "peeked"; playerId: PlayerId; cardIndex: number; kind: RevealKind }
  | { type: "matchDone"; playerId: PlayerId; reason: "player" | "system" }
  | { type: "matchWindowClosed"; reason: "allDone" | "timeout" }
  | { type: "queenSwapped"; a: Target; b: Target }
  | { type: "dutchCalled"; playerId: PlayerId }
  | { type: "turnPassed"; playerId: PlayerId }
  | { type: "gameOver"; standings: Standing[] };

export interface GridCardView {
  index: number;
  /**
   * Opaque card identity (Phase 8) — stable while the card stays in the
   * grid, never derived from its value. Sent for hidden cards too so the UI
   * can key/animate a slot without learning what is in it.
   */
  cardId: string;
  revealed: { rank: Rank; suit: Suit; value: number } | null;
  revealedUntil: number | null;
}

export interface GameView {
  youId: PlayerId;
  phase: GameState["phase"];
  stepKind: Step["kind"];
  turnPlayerId: PlayerId | null;
  deadlineAt: number | null;
  drawPileCount: number;
  /**
   * Amendment (Phase 4, approved 2026-10-26): the pile renders a count, not
   * just its top card. Metadata only — no card identity.
   */
  discardPileCount: number;
  /**
   * Amendment (Phase 4, approved 2026-10-26): the server clock at projection
   * time. Clients derive their countdown offset from it, so a skewed device
   * clock cannot distort a deadline.
   */
  serverNow: number;
  /** `cardId` is the opaque public identity of the top discard card. */
  discardTop: { cardId: string; rank: Rank; suit: Suit; value: number } | null;
  players: {
    id: PlayerId;
    name: string;
    seat: number;
    isHost: boolean;
    connected: boolean;
    cardCount: number;
    /**
     * Amendment (Phase 4, approved 2026-10-26): when this player's connection
     * dropped (server clock). The UI counts down the 60 s grace against it;
     * `null` while connected. Metadata only.
     */
    disconnectedAt: number | null;
  }[];
  myGrid: GridCardView[];
  /** `cardId` is the opaque public identity of the drawn card. */
  drawnCard: { cardId: string; rank: Rank; suit: Suit; value: number } | null;
  /**
   * The open match window. `done` holds every player who has irreversibly
   * signalled "No match" (or been auto-resolved by the server); `pending` is
   * the set the window is waiting on. Attempts do not close the window.
   */
  matchWindow: {
    rank: Rank;
    deadlineAt: number;
    done: PlayerId[];
    pending: PlayerId[];
    total: number;
  } | null;
  canBurn: boolean;
  /** The viewer may still choose "No match" in the open window. */
  canFinishMatching: boolean;
  /** The viewer's own grid version, echoed back on grid actions (plan A23). */
  myGridVersion: number;
  /** The viewer's own progress in the open window; private counts only. */
  myMatch: {
    done: boolean;
    attempts: number;
    correct: number;
    wrong: number;
    penalties: number;
    last: "correct" | "wrong" | null;
  } | null;
  /** The active viewer's pre-selected swap slot, if any. */
  selectedIndex: number | null;
  /**
   * Live reveals by other players, for the "someone is peeking" glow.
   * Metadata only: who is peeking, whose grid and which slot — **never** a
   * card id, rank, suit or value.
   */
  activePeeks: {
    playerId: PlayerId;
    targetPlayerId: PlayerId;
    cardIndex: number;
    until: number;
    kind: RevealKind;
  }[];
  canDraw: boolean;
  canDiscardDrawn: boolean;
  canSwapDrawn: boolean;
  canDutchCall: boolean;
  myPeekTokens: number;
  myQueenTokens: number;
  /** The player whose queen token is being resolved right now, if any. */
  queenResolverId: PlayerId | null;
  dutchCallerId: PlayerId | null;
  result: Standing[] | null;
}

export interface Ctx {
  now: number;
}

export type ApplyResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; error: GameError };
