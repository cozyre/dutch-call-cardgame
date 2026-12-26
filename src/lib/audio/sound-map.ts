import type { GameEvent } from "@/game/types";
import type { SfxId } from "./sounds";

/** Card draw sound: alternate between the two shipped pickup variants. */
export function drawSfxId(): SfxId {
  return Math.random() < 0.5 ? "cardDraw1" : "cardDraw2";
}

/**
 * Pure map from a server `GameEvent` to the sound(s) it should play.
 * All table events are audible, matching the card flights layer.
 * Returns an empty list for events with no dedicated sound.
 */
export function sfxForGameEvent(event: GameEvent): SfxId[] {
  switch (event.type) {
    case "cardDrawn":
      return [drawSfxId()];
    case "cardDiscarded":
      return ["cardPlay"];
    case "burned":
      return [event.correct ? "correctMatch" : "wrongMatch"];
    case "penaltyAdded":
      return [drawSfxId()];
    case "queenSwapped":
      return ["cardPlay"];
    case "dutchCalled":
      return ["dutchCall"];
    default:
      return [];
  }
}

/** Game-over result relative to the viewer: winners get the win sound. */
export function gameOverSfxId(
  standings: readonly { playerId: string; isWinner: boolean }[],
  youId: string,
): SfxId {
  return standings.some((standing) => standing.playerId === youId && standing.isWinner)
    ? "gameWin"
    : "gameLose";
}
