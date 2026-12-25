// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CARD_FLIGHT_LIFETIME_MS } from "@/components/card/card-motion";
import type { GameView, GridCardView } from "@/game/types";
import type { CardImpact } from "./card-impact";
import { useOwnGridHolds } from "./use-own-grid-holds";

const GROWTH_FALLBACK_MS = CARD_FLIGHT_LIFETIME_MS + 600;
const GAP_FALLBACK_MS = CARD_FLIGHT_LIFETIME_MS * 4;

const grid = (...ids: string[]): GridCardView[] =>
  ids.map((cardId, index) => ({
    index,
    cardId,
    revealed: null,
    revealedUntil: null,
  }));

const impact = (id: number, overrides: Partial<CardImpact> = {}): CardImpact => ({
  id,
  effect: "correct",
  rect: { x: 0, y: 0, width: 64, height: 90 },
  actorId: "you",
  ...overrides,
});

function setup(initial: {
  grid: GridCardView[];
  impacts?: CardImpact[];
  landingOwnSlots?: ReadonlySet<number>;
  incomingNewSlotFlights?: number;
}) {
  const base = {
    phase: "playing" as GameView["phase"],
    impacts: initial.impacts ?? [],
    youId: "you",
    landingOwnSlots: initial.landingOwnSlots ?? new Set<number>(),
    incomingNewSlotFlights: initial.incomingNewSlotFlights ?? 0,
  };
  return renderHook(
    (props: Parameters<typeof useOwnGridHolds>[0]) => useOwnGridHolds(props),
    { initialProps: { ...base, grid: initial.grid } },
  );
}

const ids = (cards: GridCardView[]) => cards.map((card) => card.cardId);

afterEach(() => {
  vi.useRealTimers();
});

describe("useOwnGridHolds (Steps 3–5, layout-safe)", () => {
  it("reserves the removed slot through the whole impact, then closes the gap", () => {
    vi.useFakeTimers();
    const { result, rerender } = setup({ grid: grid("a", "b", "c") });
    expect(result.current.gapSlot).toBeNull();
    expect(result.current.layoutCount).toBe(3);

    rerender({
      phase: "playing",
      impacts: [],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      incomingNewSlotFlights: 0,
      grid: grid("a", "c"),
    });
    expect(result.current.gapSlot).toBe(1);
    expect(ids(result.current.displayedGrid)).toEqual(["a", "c"]);
    // The reserved placeholder counts toward the layout, so 6→5 stays on
    // the pre-burn columns/card size and never wraps early.
    expect(result.current.layoutCount).toBe(3);

    // Another player's correct impact must not release our gap.
    rerender({
      phase: "playing",
      impacts: [impact(1, { actorId: "maya" })],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      incomingNewSlotFlights: 0,
      grid: grid("a", "c"),
    });
    act(() => vi.advanceTimersByTime(500));
    expect(result.current.gapSlot).toBe(1);

    // Our own impact keeps the gap open for its entire visible lifetime.
    rerender({
      phase: "playing",
      impacts: [impact(1, { actorId: "maya" }), impact(2)],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      incomingNewSlotFlights: 0,
      grid: grid("a", "c"),
    });
    act(() => vi.advanceTimersByTime(1_100));
    expect(result.current.gapSlot).toBe(1);

    // Once the impact is removed (glow/wave finished) the gap closes and
    // the layout count drops with it, letting Motion slide the hand shut.
    rerender({
      phase: "playing",
      impacts: [impact(1, { actorId: "maya" })],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      incomingNewSlotFlights: 0,
      grid: grid("a", "c"),
    });
    expect(result.current.gapSlot).toBeNull();
    expect(result.current.layoutCount).toBe(2);
  });

  it("never lets a stale impact release a later gap", () => {
    vi.useFakeTimers();
    const { result, rerender } = setup({
      grid: grid("a", "b", "c"),
      impacts: [impact(1)],
    });
    // A new gap opens with an old impact already present.
    rerender({
      phase: "playing",
      impacts: [impact(1)],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      incomingNewSlotFlights: 0,
      grid: grid("a", "c"),
    });
    expect(result.current.gapSlot).toBe(1);
    act(() => vi.advanceTimersByTime(GAP_FALLBACK_MS - 1));
    expect(result.current.gapSlot).toBe(1);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.gapSlot).toBeNull();
  });

  it("closes a gap via the fallback when no impact ever arrives", () => {
    vi.useFakeTimers();
    const { result, rerender } = setup({ grid: grid("a", "b") });
    rerender({
      phase: "playing",
      impacts: [],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      incomingNewSlotFlights: 0,
      grid: grid("a"),
    });
    expect(result.current.gapSlot).toBe(1);
    act(() => vi.advanceTimersByTime(GAP_FALLBACK_MS - 1));
    expect(result.current.gapSlot).toBe(1);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.gapSlot).toBeNull();
  });

  it("withholds an appended penalty card and exposes its future slot as a probe", () => {
    const { result, rerender } = setup({ grid: grid("a", "b") });
    expect(result.current.landingProbes).toEqual([]);

    // Server view-first: the grown grid commits before the penalty event.
    rerender({
      phase: "playing",
      impacts: [],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      incomingNewSlotFlights: 0,
      grid: grid("a", "b", "c"),
    });
    expect(ids(result.current.displayedGrid)).toEqual(["a", "b"]);
    expect(result.current.layoutCount).toBe(2);
    expect(result.current.hiddenSlots.size).toBe(0);
    expect(result.current.landingProbes).toEqual([
      { cardId: "c", index: 2, layoutCount: 3 },
    ]);

    // The flight is queued: the card still stays out of the hand/layout.
    rerender({
      phase: "playing",
      impacts: [],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      incomingNewSlotFlights: 1,
      grid: grid("a", "b", "c"),
    });
    expect(ids(result.current.displayedGrid)).toEqual(["a", "b"]);
    expect(result.current.landingProbes).toHaveLength(1);

    // Landing (incoming count drops to 0) reveals the card and its probe goes.
    rerender({
      phase: "playing",
      impacts: [],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      incomingNewSlotFlights: 0,
      grid: grid("a", "b", "c"),
    });
    expect(ids(result.current.displayedGrid)).toEqual(["a", "b", "c"]);
    expect(result.current.layoutCount).toBe(3);
    expect(result.current.landingProbes).toEqual([]);
  });

  it("handles local event-before-view ordering (flight active when the grid grows)", () => {
    const { result, rerender } = setup({ grid: grid("a", "b") });
    // Event pushes the flight first.
    rerender({
      phase: "playing",
      impacts: [],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      incomingNewSlotFlights: 1,
      grid: grid("a", "b"),
    });
    expect(ids(result.current.displayedGrid)).toEqual(["a", "b"]);
    expect(result.current.landingProbes).toEqual([]);

    // The view arrives while the flight is already active.
    rerender({
      phase: "playing",
      impacts: [],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      incomingNewSlotFlights: 1,
      grid: grid("a", "b", "c"),
    });
    expect(ids(result.current.displayedGrid)).toEqual(["a", "b"]);
    expect(result.current.landingProbes).toEqual([
      { cardId: "c", index: 2, layoutCount: 3 },
    ]);

    rerender({
      phase: "playing",
      impacts: [],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      incomingNewSlotFlights: 0,
      grid: grid("a", "b", "c"),
    });
    expect(ids(result.current.displayedGrid)).toEqual(["a", "b", "c"]);
  });

  it("releases queued penalties one landing at a time with matching probes", () => {
    const { result, rerender } = setup({ grid: grid("a", "b") });
    rerender({
      phase: "playing",
      impacts: [],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      incomingNewSlotFlights: 1,
      grid: grid("a", "b", "c"),
    });
    rerender({
      phase: "playing",
      impacts: [],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      incomingNewSlotFlights: 2,
      grid: grid("a", "b", "c", "d"),
    });
    expect(ids(result.current.displayedGrid)).toEqual(["a", "b"]);
    expect(result.current.layoutCount).toBe(2);
    expect(result.current.landingProbes).toEqual([
      { cardId: "c", index: 2, layoutCount: 3 },
      { cardId: "d", index: 3, layoutCount: 4 },
    ]);

    // First flight lands: only the first card enters, the second probe moves
    // to the next future slot.
    rerender({
      phase: "playing",
      impacts: [],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      incomingNewSlotFlights: 1,
      grid: grid("a", "b", "c", "d"),
    });
    expect(ids(result.current.displayedGrid)).toEqual(["a", "b", "c"]);
    expect(result.current.layoutCount).toBe(3);
    expect(result.current.landingProbes).toEqual([
      { cardId: "d", index: 3, layoutCount: 4 },
    ]);

    rerender({
      phase: "playing",
      impacts: [],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      incomingNewSlotFlights: 0,
      grid: grid("a", "b", "c", "d"),
    });
    expect(ids(result.current.displayedGrid)).toEqual(["a", "b", "c", "d"]);
    expect(result.current.layoutCount).toBe(4);
    expect(result.current.landingProbes).toEqual([]);
  });

  it("reveals a withheld penalty via the fallback when no flight ever arrives", () => {
    vi.useFakeTimers();
    const { result, rerender } = setup({ grid: grid("a", "b") });
    rerender({
      phase: "playing",
      impacts: [],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      incomingNewSlotFlights: 0,
      grid: grid("a", "b", "c"),
    });
    expect(ids(result.current.displayedGrid)).toEqual(["a", "b"]);
    act(() => vi.advanceTimersByTime(GROWTH_FALLBACK_MS - 1));
    expect(ids(result.current.displayedGrid)).toEqual(["a", "b"]);
    act(() => vi.advanceTimersByTime(1));
    expect(ids(result.current.displayedGrid)).toEqual(["a", "b", "c"]);
    expect(result.current.layoutCount).toBe(3);
  });

  it("keeps hiding swapped-in own slots while preserving the displayed grid", () => {
    const { result, rerender } = setup({ grid: grid("a", "b") });
    rerender({
      phase: "playing",
      impacts: [],
      youId: "you",
      landingOwnSlots: new Set<number>([1]),
      incomingNewSlotFlights: 0,
      grid: grid("a", "x"),
    });
    expect(ids(result.current.displayedGrid)).toEqual(["a", "x"]);
    expect([...result.current.hiddenSlots]).toEqual([1]);
    expect(result.current.layoutCount).toBe(2);
    expect(result.current.landingProbes).toEqual([]);
  });

  it("opens a burn gap even while a penalty card is withheld", () => {
    const { result, rerender } = setup({ grid: grid("a", "b") });
    // Penalty c arrives and is held.
    rerender({
      phase: "playing",
      impacts: [],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      incomingNewSlotFlights: 1,
      grid: grid("a", "b", "c"),
    });
    expect(ids(result.current.displayedGrid)).toEqual(["a", "b"]);
    // b is correctly burned while c is still flying: the gap opens at b,
    // c stays withheld, and its future probe accounts for the placeholder.
    rerender({
      phase: "playing",
      impacts: [],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      incomingNewSlotFlights: 1,
      grid: grid("a", "c"),
    });
    expect(ids(result.current.displayedGrid)).toEqual(["a"]);
    expect(result.current.gapSlot).toBe(1);
    expect(result.current.layoutCount).toBe(2);
    expect(result.current.landingProbes).toEqual([
      { cardId: "c", index: 1, layoutCount: 3 },
    ]);
  });
});
