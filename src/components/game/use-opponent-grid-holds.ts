"use client";

import { useEffect, useState } from "react";
import { CARD_FLIGHT_LIFETIME_MS } from "@/components/card/card-motion";
import type { GameView } from "@/game/types";

/** Same fail-safe window as the own-hand growth hold. */
const GROWTH_FALLBACK_MS = CARD_FLIGHT_LIFETIME_MS + 600;

interface SeenCounts {
  counts: Record<string, number>;
  incoming: Record<string, number>;
  phase: GameView["phase"];
  resetKey: unknown;
}

function countsOf(players: GameView["players"]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const player of players) counts[player.id] = player.cardCount;
  return counts;
}

function incomingOf(
  map: ReadonlyMap<string, number>,
): Record<string, number> {
  const incoming: Record<string, number> = {};
  for (const [playerId, count] of map) {
    if (count > 0) incoming[playerId] = count;
  }
  return incoming;
}

function sameRecord(
  a: Readonly<Record<string, number>>,
  b: Readonly<Record<string, number>>,
): boolean {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => a[key] === b[key]);
}

/**
 * Opponent-side companion to `useOwnGridHolds` (Phase 8, Steps 3–5 fix): a
 * penalty card increases an opponent's count-only projection immediately, but
 * the extra card/fan slot must not appear (or reflow the rail) until its
 * `newSlot` flight lands.
 *
 * Count increases are withheld on the first render after the view commits;
 * each landing of that player's `newSlot` flights releases one held card,
 * with the same fallback timer if no flight ever arrives. Both the count and
 * incoming-flight differences are reconciled during render so the hold opens
 * and releases on the same commit as the view/flight change.
 */
export function useOpponentGridHolds({
  players,
  phase,
  youId,
  incomingNewSlotFlightsByPlayer,
  resetKey,
}: {
  players: GameView["players"];
  phase: GameView["phase"];
  youId: string;
  incomingNewSlotFlightsByPlayer: ReadonlyMap<string, number>;
  /** Change this token to drop holds without diffing (e.g. label reset). */
  resetKey?: unknown;
}): Readonly<Record<string, number>> {
  const [seen, setSeen] = useState<SeenCounts>(() => ({
    counts: countsOf(players),
    incoming: incomingOf(incomingNewSlotFlightsByPlayer),
    phase,
    resetKey,
  }));
  const [holds, setHolds] = useState<Record<string, number>>({});

  const currentCounts = countsOf(players);
  const currentIncoming = incomingOf(incomingNewSlotFlightsByPlayer);
  const resetChanged = seen.resetKey !== resetKey;
  const phaseChanged = seen.phase !== phase;
  const countsChanged = !sameRecord(seen.counts, currentCounts);
  const incomingChanged = !sameRecord(seen.incoming, currentIncoming);

  if (resetChanged || phaseChanged || countsChanged || incomingChanged) {
    setSeen({
      counts: currentCounts,
      incoming: currentIncoming,
      phase,
      resetKey,
    });
    if (
      resetChanged ||
      phase !== "playing" ||
      phaseChanged ||
      seen.phase !== "playing"
    ) {
      if (Object.keys(holds).length > 0) setHolds({});
    } else {
      const next = { ...holds };
      let changed = false;

      // One withheld card is revealed per landed `newSlot` flight.
      const incomingIds = new Set<string>([
        ...Object.keys(seen.incoming),
        ...Object.keys(currentIncoming),
      ]);
      for (const playerId of incomingIds) {
        if (playerId === youId) continue;
        const before = seen.incoming[playerId] ?? 0;
        const after = currentIncoming[playerId] ?? 0;
        if (after >= before) continue;
        const landed = before - after;
        const held = next[playerId] ?? 0;
        if (held <= 0) continue;
        const remaining = Math.max(0, held - landed);
        if (remaining !== held) {
          next[playerId] = remaining;
          changed = true;
        }
      }

      // A count increase is withheld until its flight arrives.
      for (const player of players) {
        if (player.id === youId) continue;
        const previous = seen.counts[player.id] ?? player.cardCount;
        const delta = player.cardCount - previous;
        if (delta <= 0) continue;
        const held = Math.min(player.cardCount, (next[player.id] ?? 0) + delta);
        if ((next[player.id] ?? 0) !== held) {
          next[player.id] = held;
          changed = true;
        }
      }

      if (changed) setHolds(next);
    }
  }

  // Fail-safe: reveal a held count when its view change never gets a flight.
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (const [playerId, held] of Object.entries(holds)) {
      if (playerId === youId || held <= 0) continue;
      if ((incomingNewSlotFlightsByPlayer.get(playerId) ?? 0) > 0) continue;
      timers.push(
        setTimeout(() => {
          setHolds((current) =>
            current[playerId] ? { ...current, [playerId]: 0 } : current,
          );
        }, GROWTH_FALLBACK_MS),
      );
    }
    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  }, [holds, incomingNewSlotFlightsByPlayer, youId]);

  const displayedCounts: Record<string, number> = {};
  for (const player of players) {
    const held = holds[player.id] ?? 0;
    displayedCounts[player.id] = Math.max(0, player.cardCount - held);
  }
  return displayedCounts;
}
