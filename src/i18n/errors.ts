import type { UiMessage } from "./messages";

const ERROR_MESSAGES: Record<string, UiMessage> = {
  CONNECTION_FAILED: { key: "Errors.connectionFailed" },
  TIMEOUT: { key: "Errors.timeout" },
  BUSY: { key: "Errors.busy" },
  ROOM_NOT_FOUND: { key: "Errors.roomNotFound" },
  ROOM_STARTED: { key: "Errors.roomStarted" },
  ROOM_NOT_STARTED: { key: "Errors.roomNotStarted" },
  ROOM_FULL: { key: "Errors.roomFull" },
  NAME_TAKEN: { key: "Errors.nameTaken" },
  INVALID_SEAT_TOKEN: { key: "Errors.invalidSeatToken" },
  PLAYER_NOT_FOUND: { key: "Errors.playerNotFound" },
  NOT_ALLOWED: { key: "Errors.notAllowed" },
  WRONG_PHASE: { key: "Errors.wrongPhase" },
  NOT_ENOUGH_PLAYERS: { key: "Errors.notEnoughPlayers" },
  INVALID_SETTINGS: { key: "Errors.invalidSettings" },
  NOT_YOUR_TURN: { key: "Errors.notYourTurn" },
  INVALID_TARGET: { key: "Errors.invalidTarget" },
  OUT_OF_RANGE: { key: "Errors.outOfRange" },
  ALREADY_USED: { key: "Errors.alreadyUsed" },
  STALE_VIEW: { key: "Errors.staleView" },
  GAME_OVER: { key: "Errors.gameOver" },
  EMPTY_PILE: { key: "Errors.emptyPile" },
  INVALID_ACTION: { key: "Errors.invalidAction" },
  INVALID_MESSAGE: { key: "Errors.invalidMessage" },
  NO_ROOM: { key: "Errors.noRoom" },
};

/**
 * Maps a client/wire error code to localized copy. The English `message` on
 * the error is diagnostic only and never rendered by the interface.
 */
export function errorMessage(code: string | undefined): UiMessage {
  return (code && ERROR_MESSAGES[code]) || { key: "Errors.generic" };
}
