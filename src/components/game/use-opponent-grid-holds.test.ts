// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CARD_FLIGHT_LIFETIME_MS } from "@/components/card/card-motion";
import type { GameView } from "@/game/types";
import { useOpponentGridHolds } from "./use-opponent-grid-holds";

const GROWTH_FALLBACK_MS = CARD_FLIGHT_LIFETIME_MS + 600;

function players(counts: Record<string, number>): GameView["players"] {
  return Object.entries(counts).map(([id, cardCount], seat) => ({
    id,
    name: id,
    seat,
    isHost: seat === 0,
    connected: true,
    cardCount,
    disconnectedAt: null,
  }));
}

function setup(initialCounts: Record<string, number>) {
  const incoming = new Map<string, number>();
  return renderHook(
    (props: Parameters<typeof useOpponentGridHolds>[0]) =>
      useOpponentGridHolds(props),
    {
      initialProps: {
        players: players(initialCounts),
        phase: "playing" as GameView["phase"],
        youId: "you",
        incomingNewSlotFlightsByPlayer: incoming,
      },
    },
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe("useOpponentGridHolds", () => {
  it("withholds an opponent's card-count increase until its penalty flight lands", () => {
    const { result, rerender } = setup({ you: 6, maya: 6, jo: 6 });
    expect(result.current).toEqual({ you: 6, maya: 6, jo: 6 });

    // View-first ordering: the opponent's count grows before the flight event.
    rerender({
      players: players({ you: 6, maya: 7, jo: 6 }),
      phase: "playing",
      youId: "you",
      incomingNewSlotFlightsByPlayer: new Map(),
    });
    expect(result.current.maya).toBe(6);

    rerender({
      players: players({ you: 6, maya: 7, jo: 6 }),
      phase: "playing",
      youId: "you",
      incomingNewSlotFlightsByPlayer: new Map([["maya", 1]]),
    });
    expect(result.current.maya).toBe(6);

    // Landing drops the incoming count and reveals the extra card.
    rerender({
      players: players({ you: 6, maya: 7, jo: 6 }),
      phase: "playing",
      youId: "you",
      incomingNewSlotFlightsByPlayer: new Map(),
    });
    expect(result.current.maya).toBe(7);
  });

  it("supports local event-before-view ordering", () => {
    const { result, rerender } = setup({ you: 6, maya: 6 });
    rerender({
      players: players({ you: 6, maya: 6 }),
      phase: "playing",
      youId: "you",
      incomingNewSlotFlightsByPlayer: new Map([["maya", 1]]),
    });
    expect(result.current.maya).toBe(6);

    rerender({
      players: players({ you: 6, maya: 7 }),
      phase: "playing",
      youId: "you",
      incomingNewSlotFlightsByPlayer: new Map([["maya", 1]]),
    });
    expect(result.current.maya).toBe(6);

    rerender({
      players: players({ you: 6, maya: 7 }),
      phase: "playing",
      youId: "you",
      incomingNewSlotFlightsByPlayer: new Map(),
    });
    expect(result.current.maya).toBe(7);
  });

  it("releases multiple queued penalties one landing at a time", () => {
    const { result, rerender } = setup({ you: 6, maya: 6 });
    rerender({
      players: players({ you: 6, maya: 8 }),
      phase: "playing",
      youId: "you",
      incomingNewSlotFlightsByPlayer: new Map([["maya", 2]]),
    });
    expect(result.current.maya).toBe(6);

    rerender({
      players: players({ you: 6, maya: 8 }),
      phase: "playing",
      youId: "you",
      incomingNewSlotFlightsByPlayer: new Map([["maya", 1]]),
    });
    expect(result.current.maya).toBe(7);

    rerender({
      players: players({ you: 6, maya: 8 }),
      phase: "playing",
      youId: "you",
      incomingNewSlotFlightsByPlayer: new Map(),
    });
    expect(result.current.maya).toBe(8);
  });

  it("never withholds the viewer's own count and clears holds on phase changes", () => {
    const { result, rerender } = setup({ you: 6, maya: 6 });
    rerender({
      players: players({ you: 7, maya: 7 }),
      phase: "playing",
      youId: "you",
      incomingNewSlotFlightsByPlayer: new Map(),
    });
    // Both the viewer and the opponent count changes are withheld/ignored:
    // the viewer's own growth is handled by `useOwnGridHolds`; the opponent
    // hold opens.
    expect(result.current.you).toBe(7);
    expect(result.current.maya).toBe(6);

    rerender({
      players: players({ you: 7, maya: 7 }),
      phase: "over",
      youId: "you",
      incomingNewSlotFlightsByPlayer: new Map(),
    });
    expect(result.current).toEqual({ you: 7, maya: 7 });
  });

  it("reveals a withheld count via the fail-safe when no flight ever arrives", () => {
    vi.useFakeTimers();
    const { result, rerender } = setup({ you: 6, maya: 6 });
    rerender({
      players: players({ you: 6, maya: 7 }),
      phase: "playing",
      youId: "you",
      incomingNewSlotFlightsByPlayer: new Map(),
    });
    expect(result.current.maya).toBe(6);
    act(() => vi.advanceTimersByTime(GROWTH_FALLBACK_MS - 1));
    expect(result.current.maya).toBe(6);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.maya).toBe(7);
  });
});
