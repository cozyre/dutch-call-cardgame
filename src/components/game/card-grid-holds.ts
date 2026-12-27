import { CARD_FLIGHT_LIFETIME_MS } from "@/components/card/card-motion";

/** Fallback timeout when a view growth has no matching flight event yet. */
export const GROWTH_FALLBACK_MS = CARD_FLIGHT_LIFETIME_MS + 600;

/**
 * Pure grid-diff helpers for the viewer's own hand.
 *
 * The engine only shrinks a grid through a correct burn and only grows it
 * through a penalty card, so comparing the last rendered grid with the new
 * view is enough to reserve the removed slot (gap close) or hide the appended
 * penalty slot (penalty flight) on the very first render after the view
 * change — no event ordering assumption required.
 */

interface CardIdentity {
  cardId: string;
}

/**
 * Index of the single card removed from `previous`, or null when the grids
 * are not related by exactly one removal (e.g. a fresh rematch deal).
 */
export function removedSlotIndex(
  previous: readonly CardIdentity[],
  next: readonly CardIdentity[],
): number | null {
  if (previous.length !== next.length + 1) return null;
  let removed: number | null = null;
  for (let index = 0; index < previous.length; index += 1) {
    if (removed === null) {
      if (
        index < next.length &&
        previous[index]?.cardId === next[index]?.cardId
      ) {
        continue;
      }
      removed = index;
      // Verify the rest of the grid shifted by exactly one slot.
      for (
        let shifted = index + 1, target = index;
        shifted < previous.length;
        shifted += 1, target += 1
      ) {
        if (target >= next.length) return null;
        if (previous[shifted]?.cardId !== next[target]?.cardId) return null;
      }
      return removed;
    }
  }
  // The extra card is the last slot (all earlier cards match by prefix).
  return previous.length - 1;
}

/**
 * Indices appended to the grid (penalties). Returns [] when the grid did not
 * grow or changed in more than a simple append (never guess a stale slot).
 */
export function addedSlotIndices(
  previous: readonly CardIdentity[],
  next: readonly CardIdentity[],
): number[] {
  if (next.length <= previous.length) return [];
  for (let index = 0; index < previous.length; index += 1) {
    if (previous[index]?.cardId !== next[index]?.cardId) return [];
  }
  const added: number[] = [];
  for (let index = previous.length; index < next.length; index += 1) {
    added.push(index);
  }
  return added;
}
