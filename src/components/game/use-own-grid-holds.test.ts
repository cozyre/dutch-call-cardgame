// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CARD_GAP_HOLD_MS } from "@/components/card/card-motion";
import type { GameView, GridCardView } from "@/game/types";
import type { CardImpact } from "./card-impact";
import { useOwnGridHolds } from "./use-own-grid-holds";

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
}) {
  const base = {
    phase: "playing" as GameView["phase"],
    impacts: initial.impacts ?? [],
    youId: "you",
    landingOwnSlots: initial.landingOwnSlots ?? new Set<number>(),
  };
  return renderHook(
    (props: Parameters<typeof useOwnGridHolds>[0]) => useOwnGridHolds(props),
    { initialProps: { ...base, grid: initial.grid } },
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe("useOwnGridHolds (Steps 3–5)", () => {
  it("reserves the removed slot, then closes the gap ~100 ms after the viewer's impact", () => {
    vi.useFakeTimers();
    const { result, rerender } = setup({ grid: grid("a", "b", "c") });
    expect(result.current.gapSlot).toBeNull();

    rerender({
      phase: "playing",
      impacts: [],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      grid: grid("a", "c"),
    });
    expect(result.current.gapSlot).toBe(1);

    // Another player's correct impact must not release our gap.
    rerender({
      phase: "playing",
      impacts: [impact(1, { actorId: "maya" })],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      grid: grid("a", "c"),
    });
    act(() => vi.advanceTimersByTime(500));
    expect(result.current.gapSlot).toBe(1);

    // Our own impact holds the gap for CARD_GAP_HOLD_MS, then releases it.
    rerender({
      phase: "playing",
      impacts: [impact(1, { actorId: "maya" }), impact(2)],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      grid: grid("a", "c"),
    });
    act(() => vi.advanceTimersByTime(CARD_GAP_HOLD_MS - 1));
    expect(result.current.gapSlot).toBe(1);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.gapSlot).toBeNull();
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
      grid: grid("a", "c"),
    });
    expect(result.current.gapSlot).toBe(1);
    act(() => vi.advanceTimersByTime(CARD_GAP_HOLD_MS + 50));
    expect(result.current.gapSlot).toBe(1);

    // The fresh impact (id > the stale one) releases it.
    rerender({
      phase: "playing",
      impacts: [impact(1), impact(2)],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      grid: grid("a", "c"),
    });
    act(() => vi.advanceTimersByTime(CARD_GAP_HOLD_MS));
    expect(result.current.gapSlot).toBeNull();
  });

  it("hides an appended penalty slot until the flight layer covers it", () => {
    const { result, rerender } = setup({ grid: grid("a", "b") });
    expect(result.current.hiddenSlots.size).toBe(0);

    rerender({
      phase: "playing",
      impacts: [],
      youId: "you",
      landingOwnSlots: new Set<number>(),
      grid: grid("a", "b", "c"),
    });
    expect([...result.current.hiddenSlots]).toEqual([2]);

    rerender({
      phase: "playing",
      impacts: [],
      youId: "you",
      landingOwnSlots: new Set([2]),
      grid: grid("a", "b", "c"),
    });
    expect([...result.current.hiddenSlots]).toEqual([2]);

    rerender({
      phase: "playing",
      impacts: [],
      youId: "you",
      landingOwnSlots: new Set(),
      grid: grid("a", "b", "c"),
    });
    expect(result.current.hiddenSlots.size).toBe(0);
  });
});
