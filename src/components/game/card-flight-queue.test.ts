import { describe, expect, it } from "vitest";
import { flightSpecsForEvent } from "./card-flight-specs";
import {
  EMPTY_FLIGHT_QUEUE,
  deriveFlightLandings,
  flightQueueReducer,
  type FlightEntry,
  type FlightQueueState,
} from "./card-flight-queue";

function entriesFor(
  event: Parameters<typeof flightSpecsForEvent>[0],
  firstId: number,
): FlightEntry[] {
  return flightSpecsForEvent(event, "you").map((spec, offset) => ({
    id: firstId + offset,
    spec,
    allowSelectedSlot: false,
    rects: null,
  }));
}

function push(state: FlightQueueState, entries: FlightEntry[]): FlightQueueState {
  return flightQueueReducer(state, { type: "push", entries });
}

const rects = {
  from: { x: 0, y: 0, width: 50, height: 70 },
  to: { x: 100, y: 100, width: 90, height: 130 },
};

describe("card flight queue (Step 2 polish)", () => {
  it("plays one event batch at a time and promotes the next when it lands", () => {
    const first = entriesFor(
      { type: "burned", playerId: "you", rank: "7", correct: true, cardIndex: 1, penalty: false },
      1,
    );
    const second = entriesFor(
      { type: "cardDiscarded", playerId: "maya", rank: "9", suit: "S", cardIndex: null },
      2,
    );
    let state = push(EMPTY_FLIGHT_QUEUE, first);
    state = push(state, second);
    expect(state.active.map((entry) => entry.id)).toEqual([1]);
    expect(state.queue.map((batch) => batch.map((entry) => entry.id))).toEqual([[2]]);
    expect(deriveFlightLandings(state, "you").busy).toBe(true);

    // Resolving an id only touches the active batch.
    state = flightQueueReducer(state, { type: "resolve", id: 2, rects });
    expect(state.active[0]!.rects).toBeNull();

    state = flightQueueReducer(state, { type: "resolve", id: 1, rects });
    expect(state.active[0]!.rects).toEqual(rects);

    // The next batch waits until every flight of the active batch is done.
    state = flightQueueReducer(state, { type: "dismiss", id: 1 });
    expect(state.active.map((entry) => entry.id)).toEqual([2]);
    expect(state.queue).toEqual([]);
    expect(deriveFlightLandings(state, "you").busy).toBe(true);

    state = flightQueueReducer(state, { type: "dismiss", id: 2 });
    expect(state.active).toEqual([]);
    expect(deriveFlightLandings(state, "you").busy).toBe(false);
  });

  it("hides a queued queen-swap slot and reports incoming penalty newSlot flights per player", () => {
    const active = entriesFor(
      { type: "cardDiscarded", playerId: "maya", rank: "9", suit: "S", cardIndex: null },
      1,
    );
    const queued = entriesFor(
      {
        type: "queenSwapped",
        a: { playerId: "you", cardIndex: 2 },
        b: { playerId: "maya", cardIndex: 1 },
      },
      2,
    );
    expect(queued).toHaveLength(2);
    let state = push(EMPTY_FLIGHT_QUEUE, active);
    state = push(state, queued);

    // Active discard hides the discard top; the queued queen swap's incoming
    // own slot is already hidden so it never flashes before its ghost flies.
    const landings = deriveFlightLandings(state, "you");
    expect(landings.discard).toBe(true);
    expect(landings.ownSlots.has(2)).toBe(true);
    expect(landings.busy).toBe(true);

    // Both flights of the first active event resolve independently.
    state = flightQueueReducer(state, { type: "resolve", id: 1, rects });
    expect(state.active[0]!.rects).toEqual(rects);
    state = flightQueueReducer(state, { type: "dismiss", id: 1 });
    expect(state.active.map((entry) => entry.id)).toEqual([2, 3]);
    expect(state.queue).toEqual([]);
    // The queued swap's own slot stays hidden while its batch is in the air.
    expect(deriveFlightLandings(state, "you").ownSlots.has(2)).toBe(true);
  });

  it("reports incoming penalty newSlot flights per player instead of hiding an existing own slot", () => {
    const ownPenalty = entriesFor(
      { type: "penaltyAdded", playerId: "you" },
      1,
    );
    const otherPenalty = entriesFor(
      { type: "penaltyAdded", playerId: "maya" },
      2,
    );
    let state = push(EMPTY_FLIGHT_QUEUE, ownPenalty);
    state = push(state, otherPenalty);
    const landings = deriveFlightLandings(state, "you");
    // `newSlot` never hides an existing slot; the hand defers the appended
    // card itself and probes the future slot until landing.
    expect(landings.ownSlots.size).toBe(0);
    expect(landings.newSlotFlightsByPlayer.get("you")).toBe(1);
    expect(landings.newSlotFlightsByPlayer.get("maya")).toBe(1);
    expect(landings.busy).toBe(true);

    state = flightQueueReducer(state, { type: "dismiss", id: 1 });
    expect(deriveFlightLandings(state, "you").newSlotFlightsByPlayer.get("you")).toBeUndefined();
    expect(deriveFlightLandings(state, "you").newSlotFlightsByPlayer.get("maya")).toBe(1);

    // Two queued penalties for one player count as two incoming cards.
    const queuedOwn = entriesFor(
      { type: "penaltyAdded", playerId: "you" },
      3,
    );
    state = push(state, queuedOwn);
    const counted = deriveFlightLandings(state, "you");
    expect(counted.newSlotFlightsByPlayer.get("you")).toBe(1);
  });

  it("counts queued penalty flights for the same player together", () => {
    const first = entriesFor(
      { type: "penaltyAdded", playerId: "you" },
      1,
    );
    const second = entriesFor(
      { type: "penaltyAdded", playerId: "you" },
      2,
    );
    let state = push(EMPTY_FLIGHT_QUEUE, first);
    state = push(state, second);
    expect(
      deriveFlightLandings(state, "you").newSlotFlightsByPlayer.get("you"),
    ).toBe(2);
    state = flightQueueReducer(state, { type: "dismiss", id: 1 });
    expect(
      deriveFlightLandings(state, "you").newSlotFlightsByPlayer.get("you"),
    ).toBe(1);
    state = flightQueueReducer(state, { type: "dismiss", id: 2 });
    expect(
      deriveFlightLandings(state, "you").newSlotFlightsByPlayer.get("you"),
    ).toBeUndefined();
  });

  it("ignores empty pushes and dismisses for unknown ids", () => {
    let state = push(EMPTY_FLIGHT_QUEUE, []);
    expect(state).toBe(EMPTY_FLIGHT_QUEUE);
    state = flightQueueReducer(state, { type: "dismiss", id: 99 });
    expect(state).toBe(EMPTY_FLIGHT_QUEUE);
    const landings = deriveFlightLandings(state, "you");
    expect(landings).toEqual({
      discard: false,
      ownSlots: new Set<number>(),
      newSlotFlightsByPlayer: new Map<string, number>(),
      busy: false,
    });
  });
});
