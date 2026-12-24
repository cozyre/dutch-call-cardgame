import { describe, expect, it } from "vitest";
import { addedSlotIndices, removedSlotIndex } from "./card-grid-holds";

const grid = (...ids: string[]) => ids.map((cardId) => ({ cardId }));

describe("own-grid holds (Steps 3–5)", () => {
  it("finds the removed slot anywhere in the grid", () => {
    expect(removedSlotIndex(grid("a", "b", "c"), grid("a", "c"))).toBe(1);
    expect(removedSlotIndex(grid("a", "b", "c"), grid("a", "b"))).toBe(2);
    expect(removedSlotIndex(grid("a", "b", "c"), grid("b", "c"))).toBe(0);
    expect(removedSlotIndex(grid("a"), grid())).toBe(0);
  });

  it("ignores grids that did not shrink by exactly one card", () => {
    expect(removedSlotIndex(grid("a", "b"), grid("a", "b"))).toBeNull();
    expect(removedSlotIndex(grid("a", "b"), grid("a"))).toBe(1);
    expect(removedSlotIndex(grid("a", "b", "c"), grid("c", "b", "a"))).toBeNull();
    expect(removedSlotIndex(grid("a", "b", "c"), grid("x", "y"))).toBeNull();
    expect(removedSlotIndex(grid("a", "b", "c"), grid("a", "b", "c"))).toBeNull();
  });

  it("finds appended penalty slots only for a pure append", () => {
    expect(addedSlotIndices(grid("a", "b"), grid("a", "b", "c"))).toEqual([2]);
    expect(addedSlotIndices(grid("a"), grid("a", "b", "c"))).toEqual([1, 2]);
    expect(addedSlotIndices(grid("a", "b"), grid("a", "x"))).toEqual([]);
    expect(addedSlotIndices(grid("a", "b"), grid("b", "a", "c"))).toEqual([]);
    expect(addedSlotIndices(grid("a", "b"), grid("a"))).toEqual([]);
  });
});
