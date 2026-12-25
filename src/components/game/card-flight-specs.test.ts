import { describe, expect, it } from "vitest";
import { flightGeometry, flightSpecsForEvent } from "./card-flight-specs";

const discard = { kind: "pile", pile: "discard" } as const;
const draw = { kind: "pile", pile: "draw" } as const;

describe("card flight specs (Step 2)", () => {
  it("lets DrawnCardFocus own the viewer's draw and arcs opponents' draws to their seat", () => {
    expect(flightSpecsForEvent({ type: "cardDrawn", playerId: "you" }, "you")).toEqual([]);
    expect(flightSpecsForEvent({ type: "cardDrawn", playerId: "maya" }, "you")).toEqual([
      {
        key: "draw",
        from: draw,
        to: { kind: "seat", playerId: "maya" },
        face: null,
        actorId: "maya",
        delayMs: 0,
        arc: true,
      },
    ]);
  });

  it("throws the viewer's discarded focus card face-up to the discard pile", () => {
    expect(
      flightSpecsForEvent(
        {
          type: "cardDiscarded",
          playerId: "you",
          rank: "7",
          suit: "H",
          cardIndex: null,
        },
        "you",
      ),
    ).toEqual([
      {
        key: "discard",
        from: { kind: "focus", playerId: "you" },
        to: discard,
        face: { rank: "7", suit: "H" },
        actorId: "you",
        delayMs: 0,
        arc: true,
      },
    ]);
  });

  it("throws an opponent's discarded drawn card from their seat to discard", () => {
    expect(
      flightSpecsForEvent(
        {
          type: "cardDiscarded",
          playerId: "maya",
          rank: "9",
          suit: "S",
          cardIndex: null,
        },
        "you",
      ),
    ).toEqual([
      {
        key: "discard",
        from: { kind: "seat", playerId: "maya" },
        to: discard,
        face: { rank: "9", suit: "S" },
        actorId: "maya",
        delayMs: 0,
        arc: true,
      },
    ]);
  });

  it("animates both halves of the viewer's drawn-card swap", () => {
    const specs = flightSpecsForEvent(
      {
        type: "cardDiscarded",
        playerId: "you",
        rank: "7",
        suit: "H",
        cardIndex: 2,
      },
      "you",
    );
    expect(specs).toHaveLength(2);
    expect(specs[0]).toMatchObject({
      key: "swap-out",
      from: { kind: "slot", playerId: "you", cardIndex: 2 },
      to: discard,
      face: { rank: "7", suit: "H" },
      arc: true,
      delayMs: 0,
    });
    expect(specs[1]).toMatchObject({
      key: "swap-in",
      from: { kind: "focus", playerId: "you" },
      to: { kind: "slot", playerId: "you", cardIndex: 2 },
      face: null,
      arc: true,
    });
    expect(specs[1]!.delayMs).toBeGreaterThan(specs[0]!.delayMs);
  });

  it("animates an opponent's drawn-card swap from their seat", () => {
    const specs = flightSpecsForEvent(
      {
        type: "cardDiscarded",
        playerId: "jo",
        rank: "K",
        suit: "D",
        cardIndex: 1,
      },
      "you",
    );
    expect(specs).toHaveLength(2);
    expect(specs[0]).toMatchObject({
      key: "swap-out",
      from: { kind: "slot", playerId: "jo", cardIndex: 1 },
      to: discard,
      face: { rank: "K", suit: "D" },
    });
    expect(specs[1]).toMatchObject({
      key: "swap-in",
      from: { kind: "seat", playerId: "jo" },
      to: { kind: "slot", playerId: "jo", cardIndex: 1 },
      face: null,
    });
  });

  it("only animates a correct burn toward the discard pile", () => {
    expect(
      flightSpecsForEvent(
        {
          type: "burned",
          playerId: "you",
          rank: null,
          correct: false,
          cardIndex: 1,
          penalty: true,
        },
        "you",
      ),
    ).toEqual([]);
    const specs = flightSpecsForEvent(
      {
        type: "burned",
        playerId: "you",
        rank: "7",
        correct: true,
        cardIndex: 1,
        penalty: false,
      },
      "you",
    );
    expect(specs).toHaveLength(1);
    expect(specs[0]).toMatchObject({
      key: "burn",
      from: { kind: "slot", playerId: "you", cardIndex: 1 },
      to: discard,
      face: null,
      arc: true,
      effect: "correct",
    });
  });

  it("throws a penalty card from the draw pile to the penalized player's new slot", () => {
    expect(
      flightSpecsForEvent({ type: "penaltyAdded", playerId: "p1" }, "you"),
    ).toEqual([
      {
        key: "penalty",
        from: draw,
        to: { kind: "newSlot", playerId: "p1" },
        face: null,
        actorId: "p1",
        delayMs: 0,
        arc: true,
        effect: "penalty",
      },
    ]);
  });

  it("throws both queen-swapped cards across the board with a stagger", () => {
    const a = { playerId: "p0", cardIndex: 1 };
    const b = { playerId: "p2", cardIndex: 3 };
    const specs = flightSpecsForEvent({ type: "queenSwapped", a, b }, "you");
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
    expect(specs[1]!.delayMs).toBeGreaterThan(0);
  });
});

describe("flight geometry", () => {
  it("computes an arc with distance-scaled lift, scale and rotation", () => {
    const geometry = flightGeometry(
      { x: 0, y: 0, width: 50, height: 70 },
      { x: 100, y: 100, width: 100, height: 140 },
      true,
    );
    const distance = Math.hypot(125, 135);
    const lift = Math.min(96, Math.max(28, distance * 0.14 + 16));
    expect(geometry.dx).toBe(125);
    expect(geometry.dy).toBe(135);
    expect(geometry.distance).toBeCloseTo(distance);
    expect(geometry.targetScale).toBe(2);
    expect(geometry.midX).toBe(62.5);
    expect(geometry.midY).toBeCloseTo(67.5 - lift);
    expect(geometry.midScale).toBe(1.5);
    expect(geometry.rotation).toBe(18);
  });

  it("keeps straight flights flat and unrotated", () => {
    const geometry = flightGeometry(
      { x: 0, y: 0, width: 64, height: 90 },
      { x: 40, y: 20, width: 64, height: 90 },
      false,
    );
    expect(geometry.midX).toBe(20);
    expect(geometry.midY).toBe(10);
    expect(geometry.rotation).toBe(0);
    expect(geometry.targetScale).toBe(1);
  });
});
