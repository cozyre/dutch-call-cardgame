import { describe, expect, it } from "vitest";
import { flightDelta, flightSpecsForEvent } from "./card-flights";

describe("card flight specs", () => {
  it("draws a card from the draw pile to the drawn slot", () => {
    expect(flightSpecsForEvent({ type: "cardDrawn", playerId: "p0" })).toEqual([
      {
        key: "draw",
        from: { kind: "pile", pile: "draw" },
        to: { kind: "pile", pile: "drawn" },
        face: null,
        actorId: "p0",
        delayMs: 0,
        arc: false,
      },
    ]);
  });

  it("throws a discarded drawn card to the discard pile", () => {
    const specs = flightSpecsForEvent({
      type: "cardDiscarded",
      playerId: "p0",
      rank: "7",
      suit: "H",
      cardIndex: null,
    });
    expect(specs).toEqual([
      {
        key: "discard",
        from: { kind: "pile", pile: "drawn" },
        to: { kind: "pile", pile: "discard" },
        face: { rank: "7", suit: "H" },
        actorId: "p0",
        delayMs: 0,
        arc: true,
      },
    ]);
  });

  it("animates both halves of a drawn-card swap, keeping the drawn card face down", () => {
    const specs = flightSpecsForEvent({
      type: "cardDiscarded",
      playerId: "p0",
      rank: "7",
      suit: "H",
      cardIndex: 2,
    });
    expect(specs).toHaveLength(2);
    expect(specs[0]).toMatchObject({
      key: "swap-out",
      from: { kind: "slot", playerId: "p0", cardIndex: 2 },
      to: { kind: "pile", pile: "discard" },
      face: { rank: "7", suit: "H" },
      arc: true,
    });
    expect(specs[1]).toMatchObject({
      key: "swap-in",
      from: { kind: "pile", pile: "drawn" },
      to: { kind: "slot", playerId: "p0", cardIndex: 2 },
      face: null,
      arc: true,
    });
    expect(specs[1].delayMs).toBeGreaterThan(specs[0].delayMs);
  });

  it("throws both queen-swapped cards across the board with a stagger", () => {
    const a = { playerId: "p0", cardIndex: 1 };
    const b = { playerId: "p2", cardIndex: 3 };
    const specs = flightSpecsForEvent({ type: "queenSwapped", a, b });
    expect(specs).toHaveLength(2);
    expect(specs[0]).toMatchObject({
      key: "swap-a",
      from: { kind: "slot", playerId: "p0", cardIndex: 1 },
      to: { kind: "slot", playerId: "p2", cardIndex: 3 },
      face: null,
      arc: true,
      delayMs: 0,
    });
    expect(specs[1]).toMatchObject({
      key: "swap-b",
      from: { kind: "slot", playerId: "p2", cardIndex: 3 },
      to: { kind: "slot", playerId: "p0", cardIndex: 1 },
      face: null,
      arc: true,
    });
    expect(specs[1].delayMs).toBeGreaterThan(0);
  });

  it("only animates a correct burn toward the discard pile", () => {
    expect(
      flightSpecsForEvent({
        type: "burned",
        playerId: "p0",
        rank: null,
        correct: false,
        cardIndex: 1,
        penalty: true,
      }),
    ).toEqual([]);
    const specs = flightSpecsForEvent({
      type: "burned",
      playerId: "p0",
      rank: "7",
      correct: true,
      cardIndex: 1,
      penalty: false,
    });
    expect(specs).toHaveLength(1);
    expect(specs[0]).toMatchObject({
      key: "burn",
      from: { kind: "slot", playerId: "p0", cardIndex: 1 },
      to: { kind: "pile", pile: "discard" },
      face: null,
      arc: true,
    });
  });

  it("throws a penalty card from the draw pile to the penalized seat", () => {
    expect(
      flightSpecsForEvent({ type: "penaltyAdded", playerId: "p1" }),
    ).toEqual([
      {
        key: "penalty",
        from: { kind: "pile", pile: "draw" },
        to: { kind: "seat", playerId: "p1" },
        face: null,
        actorId: "p1",
        delayMs: 0,
        arc: true,
      },
    ]);
  });

  it("computes the throw delta and distance", () => {
    expect(flightDelta({ x: 10, y: 20 }, { x: 13, y: 24 })).toEqual({
      dx: 3,
      dy: 4,
      distance: 5,
    });
  });
});
