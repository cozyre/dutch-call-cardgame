import type { FlightRect, FlightSpec } from "./card-flight-specs";

/**
 * Serial flight queue for Motion card flights (Phase 8, Step 2 polish).
 *
 * Server/local events can arrive in quick bursts (multi-burn match windows,
 * chained queen swaps, bot turns). Each event becomes one flight batch; only
 * the head batch is active, so the table never shows several events' ghosts
 * flying at once. When the last flight of the active batch lands (or is
 * dropped), the next queued batch is promoted atomically.
 */

export interface FlightEntry {
  id: number;
  spec: FlightSpec;
  /**
   * True only for a viewer action that captured their clicked/selected slot
   * before sending (swap-drawn, correct burn). Other events resolve their
   * source slots from the live DOM so a leftover snapshot can never be used.
   */
  allowSelectedSlot: boolean;
  rects: { from: FlightRect; to: FlightRect } | null;
}

export interface FlightQueueState {
  /** Flights currently in the air (or waiting for anchor resolution). */
  active: FlightEntry[];
  /** Later event batches waiting for the active batch to finish. */
  queue: FlightEntry[][];
}

export const EMPTY_FLIGHT_QUEUE: FlightQueueState = { active: [], queue: [] };

export type FlightQueueAction =
  | { type: "push"; entries: FlightEntry[] }
  | { type: "resolve"; id: number; rects: { from: FlightRect; to: FlightRect } }
  | { type: "dismiss"; id: number };

export function flightQueueReducer(
  state: FlightQueueState,
  action: FlightQueueAction,
): FlightQueueState {
  switch (action.type) {
    case "push": {
      if (action.entries.length === 0) return state;
      if (state.active.length === 0 && state.queue.length === 0) {
        return { active: action.entries, queue: [] };
      }
      return { active: state.active, queue: [...state.queue, action.entries] };
    }
    case "resolve": {
      let changed = false;
      const active = state.active.map((entry) => {
        if (entry.id !== action.id || entry.rects !== null) return entry;
        changed = true;
        return { ...entry, rects: action.rects };
      });
      return changed ? { active, queue: state.queue } : state;
    }
    case "dismiss": {
      if (!state.active.some((entry) => entry.id === action.id)) return state;
      let active = state.active.filter((entry) => entry.id !== action.id);
      let queue = state.queue;
      // The next batch starts immediately once the current one is empty.
      if (active.length === 0 && queue.length > 0) {
        active = queue[0]!;
        queue = queue.slice(1);
      }
      return { active, queue };
    }
  }
}

export interface CardFlightLandings {
  /** The discard top is arriving — hide it until every queued flight lands. */
  discard: boolean;
  /** The viewer's own grid slots receiving a card — hide them until arrival. */
  ownSlots: ReadonlySet<number>;
  /**
   * Incoming `newSlot` flights per player (penalty cards appended to a grid).
   * The hand/fan withholds appended cards until these land instead of hiding
   * an already-rendered slot: a new slot in the flex flow would shift cards
   * (and move the centre piles) before its flight arrives.
   */
  newSlotFlightsByPlayer: ReadonlyMap<string, number>;
  /**
   * Flights are active or queued: inputs are held until the animation queue
   * has fully drained so the next operation never piles more cards into the
   * air at the same time.
   */
  busy: boolean;
}

export const EMPTY_FLIGHT_LANDINGS: CardFlightLandings = {
  discard: false,
  ownSlots: new Set<number>(),
  newSlotFlightsByPlayer: new Map<string, number>(),
  busy: false,
};

export function deriveFlightLandings(
  state: FlightQueueState,
  youId: string,
): CardFlightLandings {
  if (state.active.length === 0 && state.queue.length === 0) {
    return EMPTY_FLIGHT_LANDINGS;
  }
  let discard = false;
  const ownSlots = new Set<number>();
  const newSlotFlightsByPlayer = new Map<string, number>();
  const inspect = (spec: FlightSpec) => {
    if (spec.to.kind === "pile" && spec.to.pile === "discard") {
      discard = true;
    }
    if (spec.to.kind === "slot" && spec.to.playerId === youId) {
      ownSlots.add(spec.to.cardIndex);
    }
    if (spec.to.kind === "newSlot") {
      const playerId = spec.to.playerId;
      newSlotFlightsByPlayer.set(
        playerId,
        (newSlotFlightsByPlayer.get(playerId) ?? 0) + 1,
      );
    }
  };
  for (const entry of state.active) inspect(entry.spec);
  for (const batch of state.queue) {
    for (const entry of batch) inspect(entry.spec);
  }
  return { discard, ownSlots, newSlotFlightsByPlayer, busy: true };
}
