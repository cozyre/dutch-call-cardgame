"use client";

import { useEffect, useRef, useState } from "react";
import {
  CARD_FLIGHT_LIFETIME_MS,
  CARD_GAP_HOLD_MS,
} from "@/components/card/card-motion";
import type { GameView, GridCardView } from "@/game/types";
import type { CardImpact } from "./card-impact";
import { addedSlotIndices, removedSlotIndex } from "./card-grid-holds";

/** Fallback timeout when a view change has no matching flight event yet. */
const GROWTH_FALLBACK_MS = CARD_FLIGHT_LIFETIME_MS + 600;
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
}

interface PendingGrowth {
  id: number;
  slots: number[];
}

interface SeenGrid {
  ids: string[];
  phase: GameView["phase"];
  resetKey: unknown;
  generation: number;
}

export interface OwnGridHolds {
  /** Old slot index whose box stays reserved until impact + hold. */
  gapSlot: number | null;
  /** Own slots hidden while their incoming card is still flying in. */
  hiddenSlots: ReadonlySet<number>;
}

function cardIdsOf(grid: readonly GridCardView[]): string[] {
  return grid.map((entry) => entry.cardId);
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

function toIdentities(ids: readonly string[]): { cardId: string }[] {
  return ids.map((cardId) => ({ cardId }));
}

/**
 * Own-hand holds for the viewer (Phase 8, Steps 3–5):
 *  - a removed slot (correct burn) stays reserved as a hidden placeholder
 *    until the flight lands + `CARD_GAP_HOLD_MS` (~100 ms), then disappears so
 *    Motion slides the remaining cards together;
 *  - an appended slot (penalty draw) is hidden from the first render until its
 *    flight lands, while the 250 ms layout transition moves the existing
 *    cards to make room.
 *
 * Grid changes are detected during render (adjusting state from the previous
 * render, React's documented pattern) so the placeholder / hidden slot exists
 * on the very first render after the view commits — no flash when the server
 * sends the view before the card event. Effects only run timers/callbacks.
 */
export function useOwnGridHolds({
  grid,
  phase,
  impacts,
  youId,
  landingOwnSlots,
  resetKey,
}: {
  grid: readonly GridCardView[];
  phase: GameView["phase"];
  impacts: readonly CardImpact[];
  youId: string;
  landingOwnSlots: ReadonlySet<number>;
  /** Change this token to drop holds without diffing (e.g. lab reset). */
  resetKey?: unknown;
}): OwnGridHolds {
  const [seen, setSeen] = useState<SeenGrid>(() => ({
    ids: cardIdsOf(grid),
    phase,
    resetKey,
    generation: 0,
  }));
  const [gapHold, setGapHold] = useState<GapHold | null>(null);
  const [pendingGrowth, setPendingGrowth] = useState<PendingGrowth | null>(null);
  const lastImpactId = useRef(0);

  const nextIds = cardIdsOf(grid);
  const idsChanged = !sameIds(seen.ids, nextIds);
  const resetChanged = seen.resetKey !== resetKey;
  const phaseChanged = seen.phase !== phase;

  if (resetChanged || phaseChanged || idsChanged) {
    const generation = seen.generation + 1;
    setSeen({ ids: nextIds, phase, resetKey, generation });
    if (
      resetChanged ||
      phase !== "playing" ||
      phaseChanged ||
      seen.phase !== "playing"
    ) {
      if (gapHold !== null) setGapHold(null);
      if (pendingGrowth !== null) setPendingGrowth(null);
    } else {
      const previous = toIdentities(seen.ids);
      const next = toIdentities(nextIds);
      const removed = removedSlotIndex(previous, next);
      if (removed !== null) {
        let latestImpactId = 0;
        for (const impact of impacts) {
          if (impact.id > latestImpactId) latestImpactId = impact.id;
        }
        setGapHold({
          id: generation,
          position: removed,
          afterImpactId: latestImpactId,
        });
        if (pendingGrowth !== null) setPendingGrowth(null);
      } else {
        const added = addedSlotIndices(previous, next);
        if (added.length > 0) {
          setPendingGrowth({ id: generation, slots: added });
        }
      }
    }
  }

  // Once the flight layer hides the incoming slots itself, the bridge state
  // can go; it stays hidden seamlessly until the flight lands.
  if (
    pendingGrowth !== null &&
    pendingGrowth.slots.every((slot) => landingOwnSlots.has(slot))
  ) {
    setPendingGrowth(null);
  }

  // Release the reserved gap ~100 ms after the viewer's own correct-burn
  // impact, independently of the global flight queue (another queued batch
  // must not keep our hand open). If no matching impact ever arrives, a
  // fallback timer still closes the gap.
  useEffect(() => {
    if (!gapHold) {
      // Mark every current impact as seen so a stale one can never release a
      // later gap.
      for (const impact of impacts) {
        if (impact.id > lastImpactId.current) {
          lastImpactId.current = impact.id;
        }
      }
      return;
    }
    const floor = Math.max(lastImpactId.current, gapHold.afterImpactId);
    let nextImpact: CardImpact | null = null;
    for (const impact of impacts) {
      if (impact.id <= floor) continue;
      if (impact.effect !== "correct" || impact.actorId !== youId) continue;
      if (!nextImpact || impact.id > nextImpact.id) nextImpact = impact;
    }
    const holdId = gapHold.id;
    if (nextImpact) {
      lastImpactId.current = nextImpact.id;
      const timer = setTimeout(() => {
        setGapHold((current) => (current?.id === holdId ? null : current));
      }, CARD_GAP_HOLD_MS);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => {
      setGapHold((current) => (current?.id === holdId ? null : current));
    }, GAP_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [gapHold, impacts, youId]);

  // A growth with no matching flight still reveals its card after the
  // fail-safe window instead of hiding it forever.
  useEffect(() => {
    if (!pendingGrowth) return;
    const growthId = pendingGrowth.id;
    const timer = setTimeout(() => {
      setPendingGrowth((current) =>
        current?.id === growthId ? null : current,
      );
    }, GROWTH_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [pendingGrowth]);

  const hiddenSlots = new Set<number>(landingOwnSlots);
  if (pendingGrowth) {
    for (const slot of pendingGrowth.slots) hiddenSlots.add(slot);
  }

  return {
    gapSlot: phase === "playing" ? (gapHold?.position ?? null) : null,
    hiddenSlots,
  };
}
