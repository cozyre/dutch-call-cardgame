"use client";

import { useEffect, useState } from "react";
import { useReducedMotion } from "motion/react";
import type { GameView } from "@/game/types";
import {
  DEAL_REVEAL_MS,
  buildDealSchedule,
  dealEventTimes,
  dealSnapshotAt,
  type DealSchedule,
  type DealSnapshot,
} from "./deal-schedule";

export interface DealAnimation {
  /** The deal gesture is running (including intro and landing pause). */
  active: boolean;
  /** Short timer / turn-indicator fade-in after the landing pause. */
  revealing: boolean;
  schedule: DealSchedule | null;
  snapshot: DealSnapshot | null;
}

interface ActiveDeal {
  schedule: DealSchedule;
  snapshot: DealSnapshot;
}

/**
 * Drives the game-start deal animation from a `gameStarted` trigger.
 *
 * The trigger is a monotonic counter owned by the room shell (RoomView
 * listens from before the game starts, so a first-deal event is not missed
 * while GameBoard is still mounting). The deal only starts once the new
 * `playing` / `setupPeek` view is in hand; a reload or mid-game resume never
 * increments the trigger and therefore renders the final layout instantly.
 */
export function useDealAnimation({
  view,
  trigger,
  timeScale = 1,
}: {
  view: GameView;
  trigger: number;
  /** Lab slow-motion multiplier (4 = 0.25×). */
  timeScale?: number;
}): DealAnimation {
  const reduced = useReducedMotion() === true;
  const [handledTrigger, setHandledTrigger] = useState(0);
  const [activeDeal, setActiveDeal] = useState<ActiveDeal | null>(null);
  const [revealMs, setRevealMs] = useState(DEAL_REVEAL_MS);
  const [revealing, setRevealing] = useState(false);

  const inSetup = view.phase === "playing" && view.stepKind === "setupPeek";

  // Start during render (not in an effect) so the first committed frame is
  // already the empty-hand layout — no flash of the final table. Both state
  // updates are render-phase adjustments (safe under StrictMode double
  // renders, unlike a ref guard), and `view` is the freshly dealt view.
  if (trigger > handledTrigger && inSetup) {
    setHandledTrigger(trigger);
    setRevealing(false);
    const schedule = buildDealSchedule(view, { reduced, timeScale });
    setActiveDeal({
      schedule,
      snapshot: dealSnapshotAt(schedule, 0),
    });
  }

  // A step change (peek timeout, rematch, leaving setup) aborts any deal.
  // Derived during render rather than in an effect so the table never paints
  // an extra deal frame after the step has already moved on.
  if (activeDeal && !inSetup) {
    setActiveDeal(null);
  }
  const currentDeal = activeDeal && inSetup ? activeDeal : null;
  const activeSchedule = currentDeal?.schedule ?? null;

  // Walk the schedule's event instants (flight starts + landings + end).
  useEffect(() => {
    if (!activeSchedule) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (const time of dealEventTimes(activeSchedule)) {
      if (time <= 0) continue;
      timers.push(
        setTimeout(() => {
          if (time >= activeSchedule.endAt) {
            setActiveDeal(null);
            setRevealMs(activeSchedule.revealMs || DEAL_REVEAL_MS);
            setRevealing(true);
            return;
          }
          setActiveDeal((current) => {
            if (!current || current.schedule !== activeSchedule) return current;
            return {
              schedule: current.schedule,
              snapshot: dealSnapshotAt(activeSchedule, time),
            };
          });
        }, time),
      );
    }
    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  }, [activeSchedule]);

  // The post-deal fade-in ends shortly after the board unlocks.
  useEffect(() => {
    if (!revealing) return;
    const timer = setTimeout(() => setRevealing(false), revealMs);
    return () => clearTimeout(timer);
  }, [revealing, revealMs]);

  return {
    active: currentDeal !== null,
    revealing,
    schedule: currentDeal?.schedule ?? null,
    snapshot: currentDeal?.snapshot ?? null,
  };
}
