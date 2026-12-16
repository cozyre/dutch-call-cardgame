import type { Action, GameView, PlayerId, Rank } from "@/game/types";

/**
 * The practice bots' decision policy (plan §13 exception: strictly
 * in-process). A bot may only act on its own `GameView`; this module never
 * sees the truth state.
 *
 * The one piece of real "memory" here is `known`: ranks the bot has
 * legitimately seen in its own grid — at setup, from a Jack peek, or from a
 * wrong guess's private reveal. A human remembers those cards after the
 * server's 8 s reveal window closes, so a bot should too. The memory is
 * keyed by grid slot and invalidated whenever the grid changes in a way the
 * bot cannot account for (a queen swap on its grid), so it never burns a
 * slot it has not actually seen.
 */

export interface BotMemory {
  id: PlayerId;
  name: string;
  /** Step kind this bot last saw, to reset per-batch peek tracking. */
  lastStepKind: string | null;
  /** Own-grid slots peeked in the current batch. */
  peeked: Set<number>;
  /** Guards against repeating a one-shot action for the same step. */
  actedStepKey: string | null;
  /** When this bot first saw the open match window (honest think time). */
  windowSeenAt: number | null;
  /** Ranks this bot has seen in its own grid, by slot. */
  known: Map<number, Rank>;
  /** The gridVersion `known` was reconciled against. */
  knownVersion: number | null;
}

export interface BotPolicyOptions {
  /** How long the bot holds off on "No match" so the human can look first. */
  matchDecisionMs?: number;
}

/** Practice bots hold off on "No match" so the human can look first. */
export const BOT_MATCH_DECISION_MS = 2_500;

export function createBotMemory(id: PlayerId, name: string): BotMemory {
  return {
    id,
    name,
    lastStepKind: null,
    peeked: new Set<number>(),
    actedStepKey: null,
    windowSeenAt: null,
    known: new Map<number, Rank>(),
    knownVersion: null,
  };
}

export function resetBotMemory(memory: BotMemory): void {
  memory.lastStepKind = null;
  memory.peeked.clear();
  memory.actedStepKey = null;
  memory.windowSeenAt = null;
  memory.known.clear();
  memory.knownVersion = null;
}

/**
 * Picks a one-shot action for this bot, or `null` when there is nothing to
 * do. Mutates the bot's step/peek/memory bookkeeping only.
 */
export function decideBotAction(
  memory: BotMemory,
  view: GameView,
  now: number,
  options: BotPolicyOptions = {},
): Action | null {
  if (view.phase !== "playing") return null;

  if (view.stepKind !== memory.lastStepKind) {
    memory.lastStepKind = view.stepKind;
    memory.peeked.clear();
    memory.actedStepKey = null;
    memory.windowSeenAt = null;
  }

  reconcileKnownCards(memory, view);

  const stepKey = `${view.stepKind}|${view.turnPlayerId ?? "-"}|${
    view.matchWindow?.rank ?? "-"
  }`;
  const mine = view.turnPlayerId === view.youId;

  switch (view.stepKind) {
    case "setupPeek":
    case "awaitPeek": {
      if (view.myPeekTokens <= 0) return null;
      // Prefer a card the bot does not already remember; fall back to any
      // unpeeked slot so every granted token is actually spent (otherwise
      // the peek phase would idle until its deadline).
      const slot =
        view.myGrid.find(
          (entry) =>
            !memory.peeked.has(entry.index) && !memory.known.has(entry.index),
        ) ?? view.myGrid.find((entry) => !memory.peeked.has(entry.index));
      if (!slot) return null;
      memory.peeked.add(slot.index);
      return { type: "peek", cardIndex: slot.index };
    }
    case "turnStart": {
      if (!mine || memory.actedStepKey === stepKey) return null;
      // Dutch Call is offered before drawing, exactly 1 card left (plan §12
      // A6): a bot that can call does, like a real player.
      if (view.canDutchCall) {
        memory.actedStepKey = stepKey;
        return { type: "dutchCall" };
      }
      if (!view.canDraw) return null;
      memory.actedStepKey = stepKey;
      return { type: "draw" };
    }
    case "awaitChoice": {
      if (!mine || !view.canDiscardDrawn || memory.actedStepKey === stepKey) {
        return null;
      }
      memory.actedStepKey = stepKey;
      return { type: "discardDrawn" };
    }
    case "matchWindow": {
      if (!view.matchWindow) return null;
      const rank = view.matchWindow.rank;
      // Burn a card this bot has actually seen, even if its reveal window
      // has already closed — that is what memory is for.
      let target: number | null = null;
      for (const [index, knownRank] of memory.known) {
        if (knownRank !== rank) continue;
        if (index < 0 || index >= view.myGrid.length) continue;
        target = index;
        break;
      }
      const burnKey = `${stepKey}|burn|${view.myGridVersion}|${
        view.myMatch?.attempts ?? 0
      }`;
      if (target !== null && view.canBurn && memory.actedStepKey !== burnKey) {
        memory.actedStepKey = burnKey;
        return {
          type: "burn",
          cardIndex: target,
          gridVersion: view.myGridVersion,
        };
      }
      if (!view.canFinishMatching) return null;
      const doneKey = `${stepKey}|done`;
      if (memory.actedStepKey === doneKey) return null;
      // Hold "No match" for a moment so the window never closes before the
      // human has had a chance to look at their cards.
      if (memory.windowSeenAt === null) memory.windowSeenAt = now;
      const wait = options.matchDecisionMs ?? BOT_MATCH_DECISION_MS;
      if (now - memory.windowSeenAt < wait) return null;
      memory.actedStepKey = doneKey;
      return { type: "finishMatching" };
    }
    case "awaitQueenSwap": {
      if (view.queenResolverId !== view.youId || memory.actedStepKey === stepKey) {
        return null;
      }
      memory.actedStepKey = stepKey;
      return { type: "declineQueen" };
    }
    default:
      return null;
  }
}

/**
 * Reconciles the bot's slot memory against the latest projection. Reveals
 * that are still live are absorbed; a grid version the bot did not account
 * for (for example, another player's queen swap moved its cards) clears the
 * stale knowledge instead of risking a burn on a card it never saw.
 */
function reconcileKnownCards(memory: BotMemory, view: GameView): void {
  if (memory.knownVersion !== null && memory.knownVersion !== view.myGridVersion) {
    memory.known.clear();
  }
  memory.knownVersion = view.myGridVersion;
  for (const card of view.myGrid) {
    if (card.revealed) memory.known.set(card.index, card.revealed.rank);
  }
}

/**
 * Keeps the bot's memory honest after its own action landed. A correct burn
 * removes a slot (indices after it shift down), a wrong burn appends the
 * penalty card at the end (existing slots stay), and a drawn-card swap
 * replaces one slot. Any other unexpected grid change clears the memory.
 */
export function noteBotAction(
  memory: BotMemory,
  action: Action,
  afterGridVersion: number,
  correctBurn: boolean,
): void {
  if (action.type === "burn") {
    if (correctBurn) {
      const shifted = new Map<number, Rank>();
      for (const [index, rank] of memory.known) {
        if (index === action.cardIndex) continue;
        shifted.set(index > action.cardIndex ? index - 1 : index, rank);
      }
      memory.known = shifted;
    }
    memory.knownVersion = afterGridVersion;
    return;
  }
  if (action.type === "swapDrawn") {
    memory.known.delete(action.cardIndex);
    memory.knownVersion = afterGridVersion;
    return;
  }
  if (afterGridVersion !== memory.knownVersion) {
    memory.known.clear();
    memory.knownVersion = afterGridVersion;
  }
}
