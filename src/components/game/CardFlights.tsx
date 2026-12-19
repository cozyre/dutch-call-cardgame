"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
} from "react";
import { motion, useReducedMotion } from "motion/react";
import { Card } from "@/components/card/Card";
import {
  CARD_FLIGHT_LIFETIME_MS,
  CARD_FLIGHT_REDUCED_MS,
  CARD_FLIGHT_TRANSITION,
} from "@/components/card/card-motion";
import type { GameClient } from "@/lib/client/game-client";
import type { GameEvent } from "@/game/types";
import {
  resolveAnchor,
  type FlightSourcesRef,
} from "./card-flight-dom";
import {
  EMPTY_FLIGHT_QUEUE,
  deriveFlightLandings,
  flightQueueReducer,
  type CardFlightLandings,
  type FlightEntry,
} from "./card-flight-queue";
import {
  flightGeometry,
  flightSpecsForEvent,
  type FlightRect,
} from "./card-flight-specs";

/**
 * Motion card flights (Phase 8, Step 2).
 *
 * A top-level, unclipped, pointer-transparent layer that replays server card
 * events as short Motion throws: discard / swap / burn / penalty / draw /
 * queen-swap flights (the old CSS ghost layer is gone). Each room event is
 * purely decorative — the view has already changed; source rects for the
 * viewer's own focus card or clicked slot come from a pre-action snapshot so
 * they survive the view update that removes them.
 *
 * Events are played one batch at a time: if several arrive together (a match
 * window where multiple players burn, chained swaps, fast bots), the later
 * batches wait until the active batch has landed so the table never shows a
 * swarm of cards flying at once.
 *
 * The hook also reports which landing cards should stay hidden until their
 * ghost arrives (the discard top and the viewer's own swapped-in slots), plus
 * whether any flight is active or queued so inputs stay held until the queue
 * drains.
 */

export interface CardFlightsApi {
  flights: FlightEntry[];
  landings: CardFlightLandings;
  dismiss: (id: number) => void;
  pushEvent: (event: GameEvent) => void;
}

export function useCardFlights(
  client: GameClient | null,
  youId: string,
  sourcesRef: FlightSourcesRef,
): CardFlightsApi {
  const reduced = useReducedMotion() === true;
  const [state, dispatch] = useReducer(flightQueueReducer, EMPTY_FLIGHT_QUEUE);
  const { active } = state;
  const nextId = useRef(0);
  const timers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());
  const frames = useRef<Set<number>>(new Set());
  const retrying = useRef<Set<number>>(new Set());
  const youIdRef = useRef(youId);

  useEffect(() => {
    youIdRef.current = youId;
  }, [youId]);

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    retrying.current.delete(id);
    dispatch({ type: "dismiss", id });
  }, []);

  const pushEvent = useCallback((event: GameEvent) => {
    const specs = flightSpecsForEvent(event, youIdRef.current);
    if (specs.length === 0) return;
    const youId = youIdRef.current;
    const allowSelectedSlot =
      (event.type === "cardDiscarded" &&
        event.playerId === youId &&
        event.cardIndex !== null) ||
      (event.type === "burned" && event.playerId === youId && event.correct);
    const entries: FlightEntry[] = specs.map((spec) => {
      nextId.current += 1;
      return { id: nextId.current, spec, allowSelectedSlot, rects: null };
    });
    dispatch({ type: "push", entries });
  }, []);

  useEffect(() => {
    if (!client) return;
    return client.onEvent(pushEvent);
  }, [client, pushEvent]);

  // Fail-safe timers only run for the active batch; queued batches start
  // their clock when the reducer promotes them to the head.
  useEffect(() => {
    const activeIds = new Set(active.map((entry) => entry.id));
    for (const [id, timer] of timers.current) {
      if (!activeIds.has(id)) {
        clearTimeout(timer);
        timers.current.delete(id);
      }
    }
    const lifetime = reduced ? CARD_FLIGHT_REDUCED_MS : CARD_FLIGHT_LIFETIME_MS;
    for (const entry of active) {
      if (timers.current.has(entry.id)) continue;
      const timer = setTimeout(() => {
        timers.current.delete(entry.id);
        dispatch({ type: "dismiss", id: entry.id });
      }, lifetime + entry.spec.delayMs);
      timers.current.set(entry.id, timer);
    }
  }, [active, reduced]);

  useEffect(() => {
    const activeTimers = timers.current;
    const activeFrames = frames.current;
    const activeRetrying = retrying.current;
    return () => {
      for (const timer of activeTimers.values()) clearTimeout(timer);
      activeTimers.clear();
      for (const frame of activeFrames) cancelAnimationFrame(frame);
      activeFrames.clear();
      activeRetrying.clear();
    };
  }, []);

  // Resolve anchors after the view that accompanies the event has committed.
  // A missing endpoint gets one animation-frame retry (the new step's DOM may
  // still be mounting), then the flight is dropped rather than guessed.
  useLayoutEffect(() => {
    for (const entry of active) {
      if (entry.rects || retrying.current.has(entry.id)) continue;
      const resolve = (): { from: FlightRect; to: FlightRect } | null => {
        const from = resolveAnchor(
          entry.spec.from,
          "source",
          youIdRef.current,
          sourcesRef.current,
          entry.allowSelectedSlot,
        );
        const to = resolveAnchor(
          entry.spec.to,
          "destination",
          youIdRef.current,
          sourcesRef.current,
          false,
        );
        return from && to ? { from, to } : null;
      };
      const rects = resolve();
      if (rects) {
        dispatch({ type: "resolve", id: entry.id, rects });
        continue;
      }
      retrying.current.add(entry.id);
      const frame = requestAnimationFrame(() => {
        frames.current.delete(frame);
        retrying.current.delete(entry.id);
        const retry = resolve();
        if (retry) {
          dispatch({ type: "resolve", id: entry.id, rects: retry });
        } else {
          dispatch({ type: "dismiss", id: entry.id });
        }
      });
      frames.current.add(frame);
    }
  }, [active, sourcesRef]);

  const landings = useMemo(
    () => deriveFlightLandings(state, youId),
    [state, youId],
  );

  return { flights: active, landings, dismiss, pushEvent };
}

/**
 * The fixed flight layer. `flights` must come from `useCardFlights` so the
 * same events also hide their landing cards. Reduced motion replaces the
 * spatial throw with a short ghost fade (MotionConfig's
 * `reducedMotion="user"` additionally strips transforms globally).
 */
export function CardFlightsLayer({
  flights,
  onDone,
}: {
  flights: FlightEntry[];
  onDone: (id: number) => void;
}) {
  const reduced = useReducedMotion() === true;
  const resolved = flights.filter(
    (entry): entry is FlightEntry & { rects: { from: FlightRect; to: FlightRect } } =>
      entry.rects !== null,
  );
  if (resolved.length === 0) return null;
  return (
    <div
      aria-hidden="true"
      data-card-flights
      className="pointer-events-none fixed inset-0 z-[55] overflow-hidden"
    >
      {resolved.map((entry) => (
        <FlightCard
          key={entry.id}
          entry={entry}
          reduced={reduced}
          onDone={onDone}
        />
      ))}
    </div>
  );
}

function FlightCard({
  entry,
  reduced,
  onDone,
}: {
  entry: FlightEntry & { rects: { from: FlightRect; to: FlightRect } };
  reduced: boolean;
  onDone: (id: number) => void;
}) {
  const { spec, rects } = entry;
  const { from, to } = rects;
  const geometry = flightGeometry(from, to, spec.arc);
  const delay = spec.delayMs / 1000;

  return (
    <motion.div
      data-card-flight={spec.key}
      className="absolute drop-shadow-[0_12px_18px_rgba(8,16,40,0.55)] will-change-transform"
      style={{
        left: from.x,
        top: from.y,
        width: from.width,
        height: from.height,
      }}
      initial={
        reduced
          ? { opacity: 0.85 }
          : { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 }
      }
      animate={
        reduced
          ? { opacity: 0 }
          : {
              x: [0, geometry.midX, geometry.dx],
              y: [0, geometry.midY, geometry.dy],
              scale: [1, geometry.midScale, geometry.targetScale],
              rotate: [0, geometry.rotation, 0],
              opacity: [1, 1, 1],
            }
      }
      transition={
        reduced
          ? { duration: CARD_FLIGHT_REDUCED_MS / 1000, ease: "easeOut", delay }
          : { ...CARD_FLIGHT_TRANSITION, delay, times: [0, 0.45, 1] }
      }
      onAnimationComplete={() => onDone(entry.id)}
    >
      <Card
        cardId={`flight:${entry.id}`}
        face={spec.face}
        showFace={spec.face !== null}
        width={from.width}
      />
    </motion.div>
  );
}
