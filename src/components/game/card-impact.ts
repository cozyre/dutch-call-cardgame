import {
  CARD_CORRECT_IMPACT_MS,
  CARD_IMPACT_GLOW_HOLD_MS,
  CARD_IMPACT_REDUCED_MS,
  CARD_PENALTY_IMPACT_MS,
  CARD_PENALTY_PULSE_MS,
} from "@/components/card/card-motion";
import type { FlightEffect, FlightRect } from "./card-flight-specs";

/**
 * Pure keyframe specs for the Step 4/5 landing effects (`CardFlightsLayer`).
 *
 * Correct guess: an expanding radial wave (~700 ms) plus a card glow ring
 * that fades in, holds ~600 ms, then fades out. Penalty draw: a glow ring
 * around the new card pulses three times over ~1.5 s, then fades out.
 * Reduced motion drops the transform pulses/waves and uses one plain
 * fade-in/fade-out glow (the overlay never renders a trail or wave then).
 */

export interface ImpactAnimation {
  /** Total lifetime of the effect overlay (and its short label). */
  durationMs: number;
  opacity: number[];
  /** Optional scale pulse (reduced motion never sets it). */
  scale?: number[];
  /** Normalised keyframe times (same length as `opacity`). */
  times: number[];
  /** The short label stays readable across the pulses. */
  labelOpacity: number[];
  labelTimes: number[];
}

/** One landed flight's effect overlay (triggered by `useCardFlights`). */
export interface CardImpact {
  id: number;
  effect: FlightEffect;
  /** Destination card rect at landing time (discard top / new hand slot). */
  rect: FlightRect;
  /** The player who triggered the effect (correct burner / penalized seat). */
  actorId: string;
}

/** Fade-in before the correct-guess glow ring settles into its hold. */
const CORRECT_FADE_IN_MS = 120;

function normaliseTimes(ms: number[], totalMs: number): number[] {
  return ms.map((value) => value / totalMs);
}

export function impactLifetimeMs(effect: FlightEffect, reduced: boolean): number {
  if (reduced) return CARD_IMPACT_REDUCED_MS;
  return effect === "correct"
    ? CARD_CORRECT_IMPACT_MS
    : CARD_PENALTY_IMPACT_MS;
}

export function impactAnimationFor(
  effect: FlightEffect,
  reduced: boolean,
): ImpactAnimation {
  if (reduced) {
    return {
      durationMs: CARD_IMPACT_REDUCED_MS,
      opacity: [0, 1, 1, 0],
      times: [0, 0.25, 0.7, 1],
      labelOpacity: [0, 1, 1, 0],
      labelTimes: [0, 0.2, 0.75, 1],
    };
  }
  if (effect === "correct") {
    const total = CARD_CORRECT_IMPACT_MS;
    const holdStart = CORRECT_FADE_IN_MS;
    const holdEnd = Math.min(total, CORRECT_FADE_IN_MS + CARD_IMPACT_GLOW_HOLD_MS);
    return {
      durationMs: total,
      opacity: [0, 1, 1, 0],
      times: normaliseTimes([0, holdStart, holdEnd, total], total),
      labelOpacity: [0, 1, 1, 0],
      labelTimes: normaliseTimes([0, holdStart, holdEnd, total], total),
    };
  }
  // Three pulses within the first 1.5 s, then a fade to zero by the end.
  const total = CARD_PENALTY_IMPACT_MS;
  return {
    durationMs: total,
    opacity: [0, 1, 0.25, 1, 0.25, 1, 0.35, 0],
    scale: [1, 1.03, 1, 1.03, 1, 1.03, 1, 1],
    times: normaliseTimes(
      [0, 250, 500, 750, 1000, 1250, CARD_PENALTY_PULSE_MS, total],
      total,
    ),
    labelOpacity: [0, 1, 1, 0],
    labelTimes: normaliseTimes([0, 150, 1_450, total], total),
  };
}
