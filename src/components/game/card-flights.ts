import type { GameEvent, Rank, Suit } from "@/game/types";

/**
 * Event-driven card flights (plan §3.5 / Phase 7E). This module is pure: it
 * maps a server `GameEvent` to semantic source/destination anchors and faces.
 * The DOM layer resolves the anchors to screen rectangles and renders the
 * fixed-position ghost layer. A flight is purely decorative and never delays
 * applying the view — the board is already correct when the ghost starts.
 */

export type FlightAnchor =
  | { kind: "pile"; pile: "draw" | "discard" | "drawn" }
  | { kind: "slot"; playerId: string; cardIndex: number }
  | { kind: "seat"; playerId: string };

export interface FlightSpec {
  /** Unique within one event (e.g. "discard", "swap-a"). */
  key: string;
  from: FlightAnchor;
  to: FlightAnchor;
  /** Face-up content, or null for a face-down (tile back) flight. */
  face: { rank: Rank; suit: Suit } | null;
  /** Player whose seat is the fallback when a source slot is unknown. */
  actorId: string;
  delayMs: number;
  arc: boolean;
}

export function flightSpecsForEvent(event: GameEvent): FlightSpec[] {
  switch (event.type) {
    case "cardDrawn":
      return [
        {
          key: "draw",
          from: { kind: "pile", pile: "draw" },
          to: { kind: "pile", pile: "drawn" },
          face: null,
          actorId: event.playerId,
          delayMs: 0,
          arc: false,
        },
      ];
    case "cardDiscarded": {
      // cardIndex === null: the drawn card itself was discarded.
      if (event.cardIndex === null) {
        return [
          {
            key: "discard",
            from: { kind: "pile", pile: "drawn" },
            to: { kind: "pile", pile: "discard" },
            face: { rank: event.rank, suit: event.suit },
            actorId: event.playerId,
            delayMs: 0,
            arc: true,
          },
        ];
      }
      // cardIndex !== null: drawn-card swap. The swapped-out card is thrown
      // to the discard pile face-up; the drawn card (still private to the
      // actor, so face down) flies into the vacated slot.
      return [
        {
          key: "swap-out",
          from: {
            kind: "slot",
            playerId: event.playerId,
            cardIndex: event.cardIndex,
          },
          to: { kind: "pile", pile: "discard" },
          face: { rank: event.rank, suit: event.suit },
          actorId: event.playerId,
          delayMs: 0,
          arc: true,
        },
        {
          key: "swap-in",
          from: { kind: "pile", pile: "drawn" },
          to: {
            kind: "slot",
            playerId: event.playerId,
            cardIndex: event.cardIndex,
          },
          face: null,
          actorId: event.playerId,
          delayMs: 40,
          arc: true,
        },
      ];
    }
    case "burned":
      // A wrong burn leaves the card face down in its own slot; only the
      // private reveal / shake animates. A correct burn flies to the discard.
      if (!event.correct) return [];
      return [
        {
          key: "burn",
          from: {
            kind: "slot",
            playerId: event.playerId,
            cardIndex: event.cardIndex,
          },
          to: { kind: "pile", pile: "discard" },
          face: null,
          actorId: event.playerId,
          delayMs: 0,
          arc: true,
        },
      ];
    case "penaltyAdded":
      return [
        {
          key: "penalty",
          from: { kind: "pile", pile: "draw" },
          to: { kind: "seat", playerId: event.playerId },
          face: null,
          actorId: event.playerId,
          delayMs: 0,
          arc: true,
        },
      ];
    case "queenSwapped":
      return [
        {
          key: "swap-a",
          from: {
            kind: "slot",
            playerId: event.a.playerId,
            cardIndex: event.a.cardIndex,
          },
          to: {
            kind: "slot",
            playerId: event.b.playerId,
            cardIndex: event.b.cardIndex,
          },
          face: null,
          actorId: event.a.playerId,
          delayMs: 0,
          arc: true,
        },
        {
          key: "swap-b",
          from: {
            kind: "slot",
            playerId: event.b.playerId,
            cardIndex: event.b.cardIndex,
          },
          to: {
            kind: "slot",
            playerId: event.a.playerId,
            cardIndex: event.a.cardIndex,
          },
          face: null,
          actorId: event.b.playerId,
          delayMs: 40,
          arc: true,
        },
      ];
    default:
      return [];
  }
}

/** Center-to-center delta and midpoint lift for an arc flight. */
export function flightDelta(
  from: { x: number; y: number },
  to: { x: number; y: number },
): { dx: number; dy: number; distance: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return { dx, dy, distance: Math.hypot(dx, dy) };
}
