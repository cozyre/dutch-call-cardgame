"use client";

import { useEffect, useState } from "react";
import { CARD_FLIGHT_LIFETIME_MS } from "@/components/card/card-motion";
import type { GameView, GridCardView } from "@/game/types";
import type { CardImpact } from "./card-impact";
import {
  GROWTH_FALLBACK_MS,
  addedSlotIndices,
  removedSlotIndex,
} from "./card-grid-holds";

/**
 * Fallback when a correct-burn view change never gets its impact (e.g. the
 * flight was dropped because an anchor was missing). Generous enough for the
 * viewer's flight to wait behind another queued batch first.
 */
const GAP_FALLBACK_MS = CARD_FLIGHT_LIFETIME_MS * 4;

interface GapHold {
  id: number;
  position: number;
  /** Highest impact id already present when the gap opened. */
  afterImpactId: number;
  /** The viewer's correct-burn impact we are waiting to disappear. */
  impactId: number | null;
}

interface GrowthHold {
  id: number;
  /** Appended cards withheld from the rendered hand until their flights land. */
  cardIds: string[];
}

interface SeenGrid {
  ids: string[];
  incoming: number;
  phase: GameView["phase"];
  resetKey: unknown;
  generation: number;
}

export interface OwnGridLandingProbe {
  cardId: string;
  /** Full-grid card index of the withheld penalty card (probe sort order). */
  index: number;
  /** Grid cell count once this card (and any earlier held cards) is shown. */
  layoutCount: number;
}

export interface OwnGridHolds {
  /** The grid to render: withheld penalty cards are left out until landing. */
  displayedGrid: GridCardView[];
  /**
   * Card/placeholder count the grid layout must use. Kept at the pre-burn
   * count while the gap placeholder is reserved, so the columns/card size
   * never change mid-effect (no transient wrap or centre-pile jump).
   */
  layoutCount: number;
  /** Old slot index whose box stays reserved through the whole impact. */
  gapSlot: number | null;
  /** Own slots hidden while their incoming swapped card is still flying in. */
  hiddenSlots: ReadonlySet<number>;
  /**
   * Invisible future-slot probes for withheld penalty cards, in the order
   * their flights will land. The next probe's slot is the flight target.
   */
  landingProbes: readonly OwnGridLandingProbe[];
}

function cardIdsOf(grid: readonly GridCardView[]): string[] {
  return grid.map((entry) => entry.cardId);
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

function withoutIds(ids: readonly string[], removed: readonly string[]): string[] {
  if (removed.length === 0) return [...ids];
  const hide = new Set(removed);
  return ids.filter((id) => !hide.has(id));
}

function asCards(ids: readonly string[]): { cardId: string }[] {
  return ids.map((cardId) => ({ cardId }));
}

/**
 * Grid holds for the viewer (race-free animation):
 *  - a removed slot (correct burn) stays reserved as a hidden placeholder
 *    for the whole correct-guess impact, then disappears so Motion slides
 *    the remaining cards together. The layout count keeps including the
 *    placeholder while it is held, so a 6→5 desktop hand (or a mobile size
 *    threshold) does not wrap/shrink early and move the centre piles.
 *  - appended slots (penalty draws) are withheld from the rendered hand
 *    completely until their flight lands. The previous layout stays put;
 *    an invisible probe mirrors the future slot layout for the flight
 *    target, and the card enters (with existing cards sliding to make room)
 *    only on landing. Multiple queued penalties release one per landing.
 *
 * Grid changes are detected during render (adjusting state from the previous
 * render, React's documented pattern) so the hold exists on the very first
 * render after the view commits — no flash when the server sends the view
 * before the card event. Effects only run timers/callbacks.
 */
export function useOwnGridHolds({
  grid,
  phase,
  impacts,
  youId,
  landingOwnSlots,
  incomingNewSlotFlights = 0,
  resetKey,
}: {
  grid: readonly GridCardView[];
  phase: GameView["phase"];
  impacts: readonly CardImpact[];
  youId: string;
  /** Own slots hidden while a swap-in flight is still carrying their card. */
  landingOwnSlots: ReadonlySet<number>;
  /** Active + queued penalty (`newSlot`) flights headed to this viewer. */
  incomingNewSlotFlights?: number;
  /** Change this token to drop holds without diffing (e.g. lab reset). */
  resetKey?: unknown;
}): OwnGridHolds {
  const [seen, setSeen] = useState<SeenGrid>(() => ({
    ids: cardIdsOf(grid),
    incoming: incomingNewSlotFlights,
    phase,
    resetKey,
    generation: 0,
  }));
  const [gapHold, setGapHold] = useState<GapHold | null>(null);
  const [growthHold, setGrowthHold] = useState<GrowthHold | null>(null);

  const nextIds = cardIdsOf(grid);
  const idsChanged = !sameIds(seen.ids, nextIds);
  const resetChanged = seen.resetKey !== resetKey;
  const phaseChanged = seen.phase !== phase;
  const incomingChanged = seen.incoming !== incomingNewSlotFlights;
  let gapAdjusted = false;

  if (resetChanged || phaseChanged || idsChanged || incomingChanged) {
    const generation = seen.generation + 1;
    setSeen({
      ids: nextIds,
      incoming: incomingNewSlotFlights,
      phase,
      resetKey,
      generation,
    });
    if (
      resetChanged ||
      phase !== "playing" ||
      phaseChanged ||
      seen.phase !== "playing"
    ) {
      if (gapHold !== null) {
        setGapHold(null);
        gapAdjusted = true;
      }
      if (growthHold !== null) setGrowthHold(null);
    } else {
      const heldBefore = growthHold?.cardIds ?? [];
      const nextIdSet = new Set(nextIds);
      let nextHeld = heldBefore.filter((id) => nextIdSet.has(id));
      let heldChanged = !sameIds(nextHeld, heldBefore);

      if (idsChanged) {
        // Diff only the committed cards: withheld penalty cards are not part
        // of the rendered layout yet, so a burn while one is flying still
        // opens its gap at the right visible slot.
        const previousBase = withoutIds(seen.ids, heldBefore);
        const nextBase = withoutIds(nextIds, heldBefore);
        const removed = removedSlotIndex(
          asCards(previousBase),
          asCards(nextBase),
        );
        if (removed !== null) {
          let latestImpactId = 0;
          for (const impact of impacts) {
            if (impact.id > latestImpactId) latestImpactId = impact.id;
          }
          setGapHold({
            id: generation,
            position: removed,
            afterImpactId: latestImpactId,
            impactId: null,
          });
          gapAdjusted = true;
        } else {
          const added = addedSlotIndices(
            asCards(previousBase),
            asCards(nextBase),
          );
          if (added.length > 0) {
            const addedIds = nextBase.slice(previousBase.length);
            nextHeld = [...nextHeld, ...addedIds];
            heldChanged = true;
          }
        }
      }

      // One withheld penalty card is released per landed `newSlot` flight.
      if (incomingChanged) {
        const landed = Math.max(0, seen.incoming - incomingNewSlotFlights);
        if (landed > 0 && nextHeld.length > 0) {
          nextHeld = nextHeld.slice(landed);
          heldChanged = true;
        }
      }

      if (heldChanged) {
        if (nextHeld.length > 0) {
          setGrowthHold({ id: generation, cardIds: nextHeld });
        } else if (growthHold !== null) {
          setGrowthHold(null);
        }
      }
    }
  }

  // Track the viewer's own correct-burn impact and release the gap once it
  // leaves the overlay list (after the full glow/wave) — reconciled during
  // render so the hand closes on the same commit as the impact removal.
  if (!gapAdjusted && gapHold !== null) {
    if (phase !== "playing") {
      setGapHold(null);
    } else if (gapHold.impactId !== null) {
      if (!impacts.some((impact) => impact.id === gapHold.impactId)) {
        setGapHold(null);
      }
    } else {
      let nextImpact: CardImpact | null = null;
      for (const impact of impacts) {
        if (impact.id <= gapHold.afterImpactId) continue;
        if (impact.effect !== "correct" || impact.actorId !== youId) continue;
        if (!nextImpact || impact.id > nextImpact.id) nextImpact = impact;
      }
      if (nextImpact) {
        const gapId = gapHold.id;
        const targetId = nextImpact.id;
        setGapHold((current) =>
          current?.id === gapId && current.impactId === null
            ? { ...current, impactId: targetId }
            : current,
        );
      }
    }
  }

  // Fallback: if the view change never gets an impact (e.g. the flight was
  // dropped), close the gap instead of holding the placeholder forever.
  useEffect(() => {
    if (!gapHold || gapHold.impactId !== null || phase !== "playing") return;
    const holdId = gapHold.id;
    const timer = setTimeout(() => {
      setGapHold((current) =>
        current?.id === holdId && current.impactId === null ? null : current,
      );
    }, GAP_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [gapHold, phase]);

  // A growth with no matching flight still reveals its card after the
  // fail-safe window instead of hiding it forever. While flights are
  // actually in the queue we wait for their landing callbacks instead (this
  // also keeps slow-motion/lab playback and queued flights intact).
  useEffect(() => {
    if (!growthHold || incomingNewSlotFlights > 0) return;
    const holdId = growthHold.id;
    const timer = setTimeout(() => {
      setGrowthHold((current) => (current?.id === holdId ? null : current));
    }, GROWTH_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [growthHold, incomingNewSlotFlights]);

  // Also release a held card per landed incoming flight (reconciled during
  // render above). The layout count/displayed grid below reflect the released
  // card on the same commit as the landing, not one paint later.
  const heldIds = growthHold?.cardIds ?? [];
  const hidden = new Set(heldIds);
  const displayedGrid = grid.filter((entry) => !hidden.has(entry.cardId));
  const gapSlot = phase === "playing" ? (gapHold?.position ?? null) : null;
  const layoutCount = displayedGrid.length + (gapSlot !== null ? 1 : 0);

  const landingProbes: OwnGridLandingProbe[] = [];
  if (heldIds.length > 0) {
    const byId = new Map<string, GridCardView>();
    for (const card of grid) byId.set(card.cardId, card);
    for (let offset = 0; offset < heldIds.length; offset += 1) {
      const cardId = heldIds[offset]!;
      const entry = byId.get(cardId);
      if (!entry) continue;
      landingProbes.push({
        cardId,
        index: entry.index,
        layoutCount: layoutCount + offset + 1,
      });
    }
  }

  return {
    displayedGrid,
    layoutCount,
    gapSlot,
    hiddenSlots: landingOwnSlots,
    landingProbes,
  };
}
