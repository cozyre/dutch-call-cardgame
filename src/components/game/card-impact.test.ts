import { describe, expect, it } from "vitest";
import {
  CARD_CORRECT_IMPACT_MS,
  CARD_IMPACT_REDUCED_MS,
  CARD_PENALTY_IMPACT_MS,
  CARD_PENALTY_PULSE_MS,
} from "@/components/card/card-motion";
import { impactAnimationFor, impactLifetimeMs } from "./card-impact";

describe("card landing impacts (Steps 4–5)", () => {
  it("uses a shorter total lifetime for reduced motion", () => {
    expect(impactLifetimeMs("correct", false)).toBe(CARD_CORRECT_IMPACT_MS);
    expect(impactLifetimeMs("penalty", false)).toBe(CARD_PENALTY_IMPACT_MS);
    expect(impactLifetimeMs("correct", true)).toBe(CARD_IMPACT_REDUCED_MS);
    expect(impactLifetimeMs("penalty", true)).toBe(CARD_IMPACT_REDUCED_MS);
    expect(CARD_IMPACT_REDUCED_MS).toBeLessThan(CARD_CORRECT_IMPACT_MS);
  });

  it("draws the correct burn as one plain glow hold (no pulse)", () => {
    const animation = impactAnimationFor("correct", false);
    expect(animation.scale).toBeUndefined();
    expect(animation.opacity).toEqual([0, 1, 1, 0]);
    expect(animation.times[0]).toBe(0);
    expect(animation.times.at(-1)).toBe(1);
    expect(animation.times).toEqual([...animation.times].sort((a, b) => a - b));
    expect(animation.times).toHaveLength(animation.opacity.length);
    expect(animation.labelTimes).toHaveLength(animation.labelOpacity.length);
  });

  it("pulses the penalty glow three times before fading out", () => {
    const animation = impactAnimationFor("penalty", false);
    expect(animation.scale).toBeDefined();
    expect(animation.scale).toHaveLength(animation.times.length);
    const peaks = animation.opacity.filter((value) => value === 1).length;
    expect(peaks).toBe(3);
    expect(animation.opacity.at(-1)).toBe(0);
    expect(animation.times.at(-1)).toBe(1);
    expect(animation.durationMs).toBe(CARD_PENALTY_IMPACT_MS);
    expect(CARD_PENALTY_PULSE_MS).toBeLessThan(CARD_PENALTY_IMPACT_MS);
  });

  it("reduced motion uses a plain fade with no wave/pulse scale for either effect", () => {
    for (const effect of ["correct", "penalty"] as const) {
      const animation = impactAnimationFor(effect, true);
      expect(animation.scale).toBeUndefined();
      expect(animation.opacity).toEqual([0, 1, 1, 0]);
      expect(animation.opacity.at(-1)).toBe(0);
      expect(animation.durationMs).toBe(CARD_IMPACT_REDUCED_MS);
      expect(animation.labelTimes).toHaveLength(animation.labelOpacity.length);
    }
  });

  it("gives the two effects distinct shapes and lifetimes", () => {
    const correct = impactAnimationFor("correct", false);
    const penalty = impactAnimationFor("penalty", false);
    expect(correct.scale).toBeUndefined();
    expect(penalty.scale).toBeDefined();
    expect(correct.durationMs).not.toBe(penalty.durationMs);
  });
});
