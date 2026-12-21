import type { GameState, GameView, GridCardView, PlayerId } from "./types";
import { cardValue } from "./values";

/**
 * Per-player projection — the anti-cheat boundary (plan §4.4).
 *
 * Opponent grids are exposed as a count only, the center pile as a count
 * only, and the discard pile as its top card. A card value reaches a client
 * only through a live `Reveal` for that exact card, or as the drawn card of
 * the active player.
 */
export function projectView(state: GameState, playerId: PlayerId, now: number): GameView {
  const me = state.players.find((player) => player.id === playerId);
  const active = state.players[state.turnIndex];
  const step = state.step;

  const isActivePlayer = active?.id === playerId;
  const liveReveals = state.reveals.filter(
    (reveal) => reveal.playerId === playerId && reveal.until > now,
  );

  const myGrid: GridCardView[] = (me?.grid ?? []).map((card, index) => {
    // A reveal is bound to the card it exposed. If the slot now holds a
    // different card (a queen swap, a swap-draw), the reveal is dead — the
    // player must not learn the value of a card they never peeked.
    // With repeat wrong-match attempts a slot can hold several live reveals;
    // the latest `until` wins so an older (shorter) reveal cannot hide a
    // newer one early.
    let reveal: (typeof liveReveals)[number] | undefined;
    for (const entry of liveReveals) {
      if (entry.cardIndex !== index || entry.cardId !== card.id) continue;
      if (!reveal || entry.until > reveal.until) reveal = entry;
    }
    if (!reveal) {
      return { index, cardId: card.publicId, revealed: null, revealedUntil: null };
    }
    return {
      index,
      cardId: card.publicId,
      revealed: { rank: card.rank, suit: card.suit, value: cardValue(card) },
      revealedUntil: reveal.until,
    };
  });

  const discardTop = state.discardPile.length
    ? state.discardPile[state.discardPile.length - 1]
    : null;

  // Live reveals as public metadata. A reveal always targets the peeker's
  // own grid; it dies if that slot no longer holds the revealed card. The
  // card id itself never leaves this function.
  const activePeeks: GameView["activePeeks"] = [];
  for (const reveal of state.reveals) {
    if (reveal.until <= now) continue;
    const owner = state.players.find((player) => player.id === reveal.playerId);
    const card = owner?.grid[reveal.cardIndex];
    if (!card || card.id !== reveal.cardId) continue;
    const duplicate = activePeeks.find(
      (entry) =>
        entry.playerId === reveal.playerId && entry.cardIndex === reveal.cardIndex,
    );
    if (duplicate) {
      if (reveal.until > duplicate.until) {
        duplicate.until = reveal.until;
        duplicate.kind = reveal.kind;
      }
      continue;
    }
    activePeeks.push({
      playerId: reveal.playerId,
      targetPlayerId: reveal.playerId,
      cardIndex: reveal.cardIndex,
      until: reveal.until,
      kind: reveal.kind,
    });
  }

  const drawnCard =
    step.kind === "awaitChoice" && isActivePlayer
      ? {
          cardId: step.drawn.publicId,
          rank: step.drawn.rank,
          suit: step.drawn.suit,
          value: cardValue(step.drawn),
        }
      : null;

  return {
    youId: playerId,
    phase: state.phase,
    stepKind: step.kind,
    turnPlayerId: state.phase === "over" ? null : (active?.id ?? null),
    deadlineAt: deadlineOf(step),
    drawPileCount: state.drawPile.length,
    discardPileCount: state.discardPile.length,
    serverNow: now,
    discardTop: discardTop
      ? {
          cardId: discardTop.publicId,
          rank: discardTop.rank,
          suit: discardTop.suit,
          value: cardValue(discardTop),
        }
      : null,
    players: state.players.map((player) => ({
      id: player.id,
      name: player.name,
      seat: player.seat,
      isHost: player.isHost,
      connected: player.connected,
      cardCount: player.grid.length,
      disconnectedAt: player.disconnectedAt,
    })),
    myGrid,
    drawnCard,
    matchWindow:
      step.kind === "matchWindow"
        ? {
            rank: step.rank,
            deadlineAt: step.deadlineAt,
            done: state.matchDoneBy.filter((id) =>
              state.players.some((player) => player.id === id),
            ),
            pending: state.players
              .filter((player) => !state.matchDoneBy.includes(player.id))
              .map((player) => player.id),
            total: state.players.length,
          }
        : null,
    canBurn:
      step.kind === "matchWindow" &&
      me !== undefined &&
      !state.matchDoneBy.includes(playerId),
    canFinishMatching:
      step.kind === "matchWindow" &&
      me !== undefined &&
      !state.matchDoneBy.includes(playerId),
    myGridVersion: me?.gridVersion ?? 0,
    myMatch:
      step.kind === "matchWindow" && me
        ? (() => {
            const attempts = state.matchAttempts.filter(
              (entry) => entry.playerId === playerId,
            );
            const last = attempts[attempts.length - 1];
            return {
              done: state.matchDoneBy.includes(playerId),
              attempts: attempts.length,
              correct: attempts.filter((entry) => entry.correct).length,
              wrong: attempts.filter((entry) => !entry.correct).length,
              penalties: attempts.filter((entry) => entry.penalty).length,
              last: last ? (last.correct ? "correct" : "wrong") : null,
            };
          })()
        : null,
    selectedIndex:
      step.kind === "awaitChoice" && isActivePlayer ? step.selectedIndex : null,
    activePeeks,
    canDraw:
      step.kind === "turnStart" && isActivePlayer && state.drawPile.length > 0,
    canDiscardDrawn: step.kind === "awaitChoice" && isActivePlayer,
    canSwapDrawn:
      step.kind === "awaitChoice" && isActivePlayer && (me?.grid.length ?? 0) > 0,
    canDutchCall:
      step.kind === "turnStart" &&
      isActivePlayer &&
      (me?.grid.length ?? 0) === 1 &&
      state.dutchCallerId === null,
    myPeekTokens: me?.peekTokens ?? 0,
    myQueenTokens: me?.queenTokens ?? 0,
    queenResolverId: step.kind === "awaitQueenSwap" ? step.resolverId : null,
    dutchCallerId: state.dutchCallerId,
    result: state.result,
  };
}

function deadlineOf(step: GameState["step"]): number | null {
  switch (step.kind) {
    case "setupPeek":
    case "awaitChoice":
    case "matchWindow":
    case "awaitPeek":
    case "awaitQueenSwap":
      return step.deadlineAt;
    default:
      return null;
  }
}
