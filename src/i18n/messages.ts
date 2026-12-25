import type { Rank, Suit } from "@/game/types";

/**
 * A private-use marker used only by the in-process practice/dev client when
 * no display name was given. The current locale renders it as "You"; the raw
 * token is retained in descriptors so switching language never leaks a
 * translated word into game state or storage.
 */
export const LOCAL_SELF_NAME = "\uE000self";

/** Placeholder for a missing player record in event copy. */
export const UNKNOWN_NAME = "\uE001someone";

interface MessageValueMap {
  "Common.language": undefined;
  "Common.howToPlay": undefined;
  "Common.you": undefined;
  "Common.someone": undefined;
  "Cards.faceLabel": { rank: Rank; suit: Suit };
  "Home.errors.enterName": undefined;
  "Home.errors.roomCode": undefined;
  "Home.errors.create": undefined;
  "Home.errors.join": undefined;
  "Lobby.join.enterName": undefined;
  "Lobby.join.fallback": undefined;
  "Game.header.timer": { seconds: number };
  "Game.board.turnStatus": undefined;
  "Game.board.dutchCall": undefined;
  "Game.board.swapCards": undefined;
  "Game.board.swapCardsAria": undefined;
  "Game.board.skip": undefined;
  "Game.board.yourCards": undefined;
  "Game.board.checking": undefined;
  "Game.board.verbs.peek": undefined;
  "Game.board.verbs.burn": undefined;
  "Game.board.verbs.pick": undefined;
  "Game.board.verbs.select": undefined;
  "Game.center.region": undefined;
  "Game.center.draw": { count: number };
  "Game.center.discardPile": undefined;
  "Game.center.discard": undefined;
  "Game.center.drawCard": undefined;
  "Game.center.discardTop": { rank: Rank; suit: Suit };
  "Game.center.empty": undefined;
  "Game.drawn.summary": { rank: Rank; suit: Suit; value: number };
  "Game.drawn.region": undefined;
  "Game.drawn.instruction": undefined;
  "Game.drawn.swapWithCard": undefined;
  "Game.drawn.swap": undefined;
  "Game.drawn.discard": undefined;
  "Game.drawn.swapAriaSelected": { index: number };
  "Game.drawn.swapAriaEmpty": undefined;
  "Game.dutchDialog.title": undefined;
  "Game.dutchDialog.body": { name: string };
  "Game.dutchDialog.bodySelf": undefined;
  "Game.dutchDialog.confirm": undefined;
  "Game.dutchDialog.cancel": undefined;
  "Game.match.heading": { rank: Rank };
  "Game.match.timerLabel": { clock: string };
  "Game.match.noMatch": undefined;
  "Game.match.noMatchAria": undefined;
  "Game.match.done": undefined;
  "Game.connection.lost": undefined;
  "Game.connection.reconnecting": undefined;
  "Game.connection.seatWaits": { time: string };
  "Game.connection.trying": undefined;
  "Game.results.roundOver": undefined;
  "Game.results.playAgain": undefined;
  "Game.results.starting": undefined;
  "Game.results.leave": undefined;
  "Game.results.standings": undefined;
  "Game.results.pointsLowest": undefined;
  "Game.results.emptied": undefined;
  "Game.seat.reconnecting": { time: string };
  "Game.seat.theirTurnClock": { time: string };
  "Game.seat.theirTurn": undefined;
  "Game.seat.cards": { count: number };
  "Game.headline.gameOver": undefined;
  "Game.headline.peekMine": undefined;
  "Game.headline.peeking": undefined;
  "Game.headline.yourTurn": undefined;
  "Game.headline.choosing": { name: string };
  "Game.headline.turn": { name: string };
  "Game.headline.dealing": undefined;
  "Game.headline.matchWindow": undefined;
  "Game.headline.peekWindow": undefined;
  "Game.headline.swapOwn": undefined;
  "Game.headline.maySwap": { name: string };
  "Game.headline.queenSwap": undefined;
  "Game.peek.badge": { index: number };
  "Game.event.playerJoined": { name: string };
  "Game.event.playerLeft": { name: string };
  "Game.event.gameStarted": undefined;
  "Game.event.drew": { name: string };
  "Game.event.discardedJack": { name: string };
  "Game.event.discarded": { name: string; rank: Rank };
  "Game.event.matchedJack": { name: string };
  "Game.event.matched": { name: string; rank: Rank };
  "Game.event.wrongBurn": { name: string };
  "Game.event.wrongBurnNoPenalty": { name: string };
  "Game.event.queenGained": { name: string };
  "Game.event.outForWindow": { name: string };
  "Game.event.finishedMatching": { name: string };
  "Game.event.swapped": { name: string };
  "Game.event.calledDutch": { name: string };
  "Game.event.gameOver": undefined;
  "Game.match.progress": { done: number; total: number };
  "Game.match.progressWaiting": { done: number; total: number; names: string[] };
  "Game.match.body.done": undefined;
  "Game.match.body.wrong": undefined;
  "Game.match.body.correct": { rank: Rank };
  "Game.match.body.mine": { rank: Rank };
  "Game.match.body.other": { name: string; rank: Rank };
  "Game.match.wrongHint": undefined;
  "Game.hint.tapToPeek": undefined;
  "Game.hint.selected": undefined;
  "Game.hint.tapToSwap": undefined;
  "Game.hint.noMatchWaiting": undefined;
  "Game.hint.wrong": undefined;
  "Game.hint.matched": undefined;
  "Game.hint.tapRank": { rank: Rank };
  "Game.hint.pickTwo": undefined;
  "Game.queen.pickPrompt": undefined;
  "Game.queen.pickSecond": undefined;
  "Game.queen.pickedBoth": undefined;
  "Game.queen.waiting": { name: string };
  "Game.status.setupPeekMine": undefined;
  "Game.status.setupPeekOthers": undefined;
  "Game.status.turnDutch": undefined;
  "Game.status.turnDraw": undefined;
  "Game.status.waiting": { name: string };
  "Game.status.waitingPlayer": undefined;
  "Game.status.choosing": { name: string };
  "Game.status.drawnNoSelection": { rank: Rank; suit: Suit };
  "Game.status.drawnSelected": undefined;
  "Game.status.peekMine": { count: number };
  "Game.status.peekWaiting": undefined;
  "Game.board.noCards": undefined;
  "Game.board.cardAction": { verb: string; index: number };
  "Game.board.opponents": undefined;
  "Game.board.pickCard": { name: string };
  "Game.board.faceDownCount": { count: number };
  "Game.board.pickForSwap": { count: number };
  "Game.board.pickCardAria": { action: string; index: number };
  "Game.announce.gameOverTitle": undefined;
  "Game.announce.gameOverCheck": undefined;
  "Game.announce.gameOverInstant": { name: string };
  "Game.announce.gameOverLowest": { name: string; points: number };
  "Game.announce.gameOverTie": { names: string[]; points: number };
  "Game.announce.gameOnTitle": undefined;
  "Game.announce.peekTitle": undefined;
  "Game.announce.peekDetail": { count: number };
  "Game.announce.turnTitle": { name: string };
  "Game.announce.nextTurn": undefined;
  "Game.announce.turnMineDutch": undefined;
  "Game.announce.turnMineDraw": undefined;
  "Game.announce.turnWait": { name: string };
  "Game.announce.turnWaitDraw": undefined;
  "Game.announce.swapYouTitle": undefined;
  "Game.announce.swapYouDetail": undefined;
  "Game.announce.swapTitle": { name: string };
  "Game.announce.swapDefaultTitle": undefined;
  "Game.announce.swapDetail": { name: string };
  "Game.announce.swapDefaultDetail": undefined;
  "Game.announce.dutchTitle": undefined;
  "Game.announce.dutchYouDetail": undefined;
  "Game.announce.dutchOtherDetail": { name: string };
  "Game.results.calledDutch": { name: string };
  "Game.results.wins": { name: string };
  "Game.results.tie": { names: string[] };
  "Game.results.instant": { name: string };
  "Game.results.lowest": { points: number };
  "Game.results.waitingHost": { name: string };
  "Game.results.waitingHostUnknown": undefined;
  "Game.results.youName": { name: string };
  "Game.results.cardLabel": { rank: Rank; suit: Suit; value: number };
  "Errors.generic": undefined;
  "Errors.connectionFailed": undefined;
  "Errors.timeout": undefined;
  "Errors.busy": undefined;
  "Errors.roomNotFound": undefined;
  "Errors.roomStarted": undefined;
  "Errors.roomNotStarted": undefined;
  "Errors.roomFull": undefined;
  "Errors.nameTaken": undefined;
  "Errors.invalidSeatToken": undefined;
  "Errors.playerNotFound": undefined;
  "Errors.notAllowed": undefined;
  "Errors.wrongPhase": undefined;
  "Errors.notEnoughPlayers": undefined;
  "Errors.invalidSettings": undefined;
  "Errors.notYourTurn": undefined;
  "Errors.invalidTarget": undefined;
  "Errors.outOfRange": undefined;
  "Errors.alreadyUsed": undefined;
  "Errors.staleView": undefined;
  "Errors.gameOver": undefined;
  "Errors.emptyPile": undefined;
  "Errors.invalidAction": undefined;
  "Errors.invalidMessage": undefined;
  "Errors.noRoom": undefined;
  "Dev.cards.drawFocus": undefined;
  "Dev.cards.opponentDiscard": undefined;
  "Dev.cards.opponentSwap": undefined;
  "Dev.cards.correctBurn": undefined;
  "Dev.cards.penaltyDraw": undefined;
  "Dev.cards.replayDeal": undefined;
  "Dev.cards.slowMotion": undefined;
  "Dev.cards.reset": undefined;
  "Dev.cards.timerAria": { seconds: number };
  "Dev.cards.chooseCard": undefined;
  "Dev.cards.tapDraw": undefined;
  "Dev.cards.selectedHint": { index: number };
  "Dev.cards.swapHint": undefined;
  "Dev.cards.lastTimeout": undefined;
  "Dev.cards.lastDiscarded": { rank: Rank; suit: Suit; value: number };
  "Dev.cards.lastSwapped": { slot: number; rank: Rank; suit: Suit };
  "Dev.cards.lastOpponentDiscard": undefined;
  "Dev.cards.lastOpponentSwap": undefined;
  "Dev.cards.lastCorrectBurn": { slot: number };
  "Dev.cards.lastPenaltyDraw": undefined;
  "Dev.cards.lastDeal": undefined;
}

export type MessageKey = keyof MessageValueMap;

/** A message key paired with exactly the raw values that key needs. */
export type UiMessage = {
  [K in MessageKey]: undefined extends MessageValueMap[K]
    ? { key: K; values?: undefined }
    : { key: K; values: MessageValueMap[K] };
}[MessageKey];

export type MessageValues<K extends MessageKey> = MessageValueMap[K];

/** Stable identity for duplicate-toast merging and live-region freezing. */
export function messageId(message: UiMessage): string {
  return message.values === undefined
    ? message.key
    : `${message.key}|${JSON.stringify(message.values)}`;
}

export function hasMessageValues(
  message: UiMessage,
): message is Extract<UiMessage, { values: unknown }> {
  return message.values !== undefined;
}
