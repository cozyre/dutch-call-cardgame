import { CARD_FLIGHT_STAGGER_MS } from "@/components/card/card-motion";
import type { GameEvent, Rank, Suit } from "@/game/types";

/**
 * Event-driven card flights (Phase 8, Step 2). Pure mapping from a server
 * `GameEvent` to semantic source/destination anchors and card faces. The DOM
 * layer (`CardFlights`) resolves anchors to rectangles and plays the Motion
 * flight; a flight is purely decorative and never delays applying the view.
 */

export type FlightAnchor =
  | { kind: "pile"; pile: "draw" | "discard" }
  | { kind: "slot"; playerId: string; cardIndex: number }
  /** The newest slot of a player's grid (the card a penalty just added). */
  | { kind: "newSlot"; playerId: string }
  | { kind: "seat"; playerId: string }
  /** The viewer's own draw-focus card (`DrawnCardFocus`). */
  | { kind: "focus"; playerId: string };

/** Landing treatment attached to a flight (Steps 4–5). */
export type FlightEffect = "correct" | "penalty";

export interface FlightSpec {
  /** Unique within one event (e.g. "discard", "swap-in"). */
  key: string;
  from: FlightAnchor;
  to: FlightAnchor;
  /** Face-up content, or null for a face-down (tile back) flight. */
  face: { rank: Rank; suit: Suit } | null;
  /** Player whose seat is the fallback when a source slot is unknown. */
  actorId: string;
  delayMs: number;
  arc: boolean;
  /**
   * Optional landing treatment: trail tone, impact wave/pulse, card glow and
   * short label ("Correct" / "+1 card"). Only correct burns and penalty draws.
   */
  effect?: FlightEffect;
}

export function flightSpecsForEvent(
  event: GameEvent,
  youId: string,
): FlightSpec[] {
  const discard: FlightAnchor = { kind: "pile", pile: "discard" };
  switch (event.type) {
    case "cardDrawn": {
      // The viewer's own draw is already animated by DrawnCardFocus.
      if (event.playerId === youId) return [];
      return [
        {
          key: "draw",
          from: { kind: "pile", pile: "draw" },
          to: { kind: "seat", playerId: event.playerId },
          face: null,
          actorId: event.playerId,
          delayMs: 0,
          arc: true,
        },
      ];
    }
    case "cardDiscarded": {
      const face = { rank: event.rank, suit: event.suit };
      // cardIndex === null: the drawn card itself was discarded. For the
      // viewer it leaves the focus stage; for an opponent it leaves their
      // seat (their drawn card was private).
      if (event.cardIndex === null) {
        return [
          {
            key: "discard",
            from:
              event.playerId === youId
                ? { kind: "focus", playerId: event.playerId }
                : { kind: "seat", playerId: event.playerId },
            to: discard,
            face,
            actorId: event.playerId,
            delayMs: 0,
            arc: true,
          },
        ];
      }
      // cardIndex !== null: drawn-card swap. The swapped-out card goes to
      // discard face up; the drawn card lands face down in the vacated slot.
      const slot: FlightAnchor = {
        kind: "slot",
        playerId: event.playerId,
        cardIndex: event.cardIndex,
      };
      return [
        {
          key: "swap-out",
          from: slot,
          to: discard,
          face,
          actorId: event.playerId,
          delayMs: 0,
          arc: true,
        },
        {
          key: "swap-in",
          from:
            event.playerId === youId
              ? { kind: "focus", playerId: event.playerId }
              : { kind: "seat", playerId: event.playerId },
          to: slot,
          face: null,
          actorId: event.playerId,
          delayMs: CARD_FLIGHT_STAGGER_MS,
          arc: true,
        },
      ];
    }
    case "burned": {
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
          to: discard,
          // The burned event carries only the rank (no suit), so the flight
          // stays face down; the discard top shows the real face.
          face: null,
          actorId: event.playerId,
          delayMs: 0,
          arc: true,
          effect: "correct",
        },
      ];
    }
    case "penaltyAdded":
      return [
        {
          key: "penalty",
          from: { kind: "pile", pile: "draw" },
          // Land in the newly added last slot of the penalized player's hand
          // (falls back to their seat when no slot DOM exists, e.g. mobile
          // opponent fans).
          to: { kind: "newSlot", playerId: event.playerId },
          face: null,
          actorId: event.playerId,
          delayMs: 0,
          arc: true,
          effect: "penalty",
        },
      ];
    case "queenSwapped": {
      const a: FlightAnchor = {
        kind: "slot",
        playerId: event.a.playerId,
        cardIndex: event.a.cardIndex,
      };
      const b: FlightAnchor = {
        kind: "slot",
        playerId: event.b.playerId,
        cardIndex: event.b.cardIndex,
      };
      return [
        {
          key: "swap-a",
          from: a,
          to: b,
          face: null,
          actorId: event.a.playerId,
          delayMs: 0,
          arc: true,
        },
        {
          key: "swap-b",
          from: b,
          to: a,
          face: null,
          actorId: event.b.playerId,
          delayMs: CARD_FLIGHT_STAGGER_MS,
          arc: true,
        },
      ];
    }
    default:
      return [];
  }
}

/** A viewport-space rectangle (for a card or a card-sized anchor). */
export interface FlightRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FlightGeometry {
  /** End translation from the source's top-left to the target's. */
  dx: number;
  dy: number;
  distance: number;
  targetScale: number;
  /** Midpoint of the keyframe path (arc lift / straight line). */
  midX: number;
  midY: number;
  midScale: number;
  /** Mid-flight rotation in degrees (0 for straight flights). */
  rotation: number;
}

/** Center-to-center delta, midpoint lift, end scale and rotation for a flight. */
export function flightGeometry(
  from: FlightRect,
  to: FlightRect,
  arc: boolean,
): FlightGeometry {
  const fromX = from.x + from.width / 2;
  const fromY = from.y + from.height / 2;
  const toX = to.x + to.width / 2;
  const toY = to.y + to.height / 2;
  const dx = toX - fromX;
  const dy = toY - fromY;
  const distance = Math.hypot(dx, dy);
  // A longer throw lifts higher; short swaps still get a clear arc. Keep the
  // lift modest so a draw from the center pile to an opponent reads as a
  // path from the pile to their cards, not a hop across the whole table.
  const lift = arc ? Math.min(96, Math.max(28, distance * 0.14 + 16)) : 0;
  const targetScale = from.width > 0 ? to.width / from.width : 1;
  return {
    dx,
    dy,
    distance,
    targetScale,
    midX: dx / 2,
    midY: dy / 2 - lift,
    midScale: (1 + targetScale) / 2,
    rotation: arc ? (dx >= 0 ? 18 : -18) : 0,
  };
}
