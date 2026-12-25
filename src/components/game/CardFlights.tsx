"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { motion, useReducedMotion } from "motion/react";
import { Card } from "@/components/card/Card";
import {
  CARD_FLIGHT_DURATION_S,
  CARD_FLIGHT_EASE,
  CARD_FLIGHT_LIFETIME_MS,
  CARD_FLIGHT_REDUCED_LIFETIME_MS,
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
  type FlightEffect,
  type FlightGeometry,
  type FlightRect,
} from "./card-flight-specs";
import { impactLifetimeMs, type CardImpact } from "./card-impact";
import { ImpactOverlay } from "./CardImpacts";

/**
 * Motion card flights (Phase 8, Steps 2–5).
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
 * Step 4/5: a correct burn trails green and a penalty trails red (skipped for
 * reduced motion). Landing creates a `CardImpact` (expanding green wave +
 * glow for a correct burn; repeating red pulse glow for a penalty) that lives
 * briefly above the table without holding the flight queue, so the board can
 * reveal each landing card and close the hand gap after the full effect.
 *
 * The hook also reports which landing cards should stay hidden until their
 * ghost arrives (the discard top and the viewer's own swapped-in slots), how
 * many penalty `newSlot` flights are still incoming per player (the hand/fan
 * withholds appended cards until those land), plus whether any flight is
 * active or queued so inputs stay held until the queue drains.
 */

export interface CardFlightsApi {
  flights: FlightEntry[];
  impacts: CardImpact[];
  landings: CardFlightLandings;
  dismiss: (id: number) => void;
  land: (entry: FlightEntry) => void;
  pushEvent: (event: GameEvent) => void;
}

export function useCardFlights(
  client: GameClient | null,
  youId: string,
  sourcesRef: FlightSourcesRef,
  /** Playback-speed multiplier for the lab's slow-motion toggle (4 = 0.25×). */
  timeScale = 1,
): CardFlightsApi {
  const reduced = useReducedMotion() === true;
  const timeScaleRef = useRef(timeScale);
  useEffect(() => {
    timeScaleRef.current = timeScale;
  }, [timeScale]);
  const [state, dispatch] = useReducer(flightQueueReducer, EMPTY_FLIGHT_QUEUE);
  const [impacts, setImpacts] = useState<CardImpact[]>([]);
  const { active } = state;
  const nextId = useRef(0);
  const nextImpactId = useRef(0);
  const timers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());
  const impactTimers = useRef<Map<number, ReturnType<typeof setTimeout>>>(
    new Map(),
  );
  const frames = useRef<Set<number>>(new Set());
  const retrying = useRef<Set<number>>(new Set());
  const landed = useRef<Set<number>>(new Set());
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

  const land = useCallback(
    (entry: FlightEntry) => {
      // Both `onAnimationComplete` and the fail-safe timer can fire for the
      // same flight; only the first landing creates an impact.
      if (landed.current.has(entry.id)) return;
      landed.current.add(entry.id);
      const effect = entry.spec.effect;
      if (effect && entry.rects) {
        nextImpactId.current += 1;
        const impact: CardImpact = {
          id: nextImpactId.current,
          effect,
          rect: entry.rects.to,
          actorId: entry.spec.actorId,
        };
        setImpacts((items) => [...items, impact]);
        const timer = setTimeout(() => {
          impactTimers.current.delete(impact.id);
          setImpacts((items) => items.filter((item) => item.id !== impact.id));
        }, (impactLifetimeMs(effect, reduced) + 80) * timeScaleRef.current);
        impactTimers.current.set(impact.id, timer);
      }
      dismiss(entry.id);
    },
    [dismiss, reduced],
  );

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
  // their clock when the reducer promotes them to the head. The reduced
  // lifetime keeps a margin over the fade so `onAnimationComplete` can still
  // fire the landing effect first.
  useEffect(() => {
    const activeIds = new Set(active.map((entry) => entry.id));
    for (const [id, timer] of timers.current) {
      if (!activeIds.has(id)) {
        clearTimeout(timer);
        timers.current.delete(id);
      }
    }
    const lifetime =
      (reduced ? CARD_FLIGHT_REDUCED_LIFETIME_MS : CARD_FLIGHT_LIFETIME_MS) *
      timeScale;
    for (const entry of active) {
      if (timers.current.has(entry.id)) continue;
      const timer = setTimeout(() => {
        timers.current.delete(entry.id);
        // Fail-safe landing still runs the effect (when anchors resolved)
        // so the impact/label never goes missing if the completion callback
        // was skipped (hidden tab, interrupted animation, …).
        land(entry);
      }, lifetime + entry.spec.delayMs * timeScale);
      timers.current.set(entry.id, timer);
    }
  }, [active, reduced, timeScale, land]);

  useEffect(() => {
    const activeTimers = timers.current;
    const activeImpactTimers = impactTimers.current;
    const activeFrames = frames.current;
    const activeRetrying = retrying.current;
    return () => {
      for (const timer of activeTimers.values()) clearTimeout(timer);
      activeTimers.clear();
      for (const timer of activeImpactTimers.values()) clearTimeout(timer);
      activeImpactTimers.clear();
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

  return { flights: active, impacts, landings, dismiss, land, pushEvent };
}

/**
 * The fixed flight layer. `flights`/`impacts` must come from `useCardFlights`
 * so the same events also hide their landing cards. Reduced motion replaces
 * the spatial throw with a short ghost fade and drops trails/waves (MotionConfig's
 * `reducedMotion="user"` additionally strips transforms globally).
 */
export function CardFlightsLayer({
  flights,
  impacts,
  onLand,
  timeScale = 1,
}: {
  flights: FlightEntry[];
  impacts: CardImpact[];
  onLand: (entry: FlightEntry) => void;
  /** Playback-speed multiplier for the lab's slow-motion toggle (4 = 0.25×). */
  timeScale?: number;
}) {
  const reduced = useReducedMotion() === true;
  const resolved = flights.filter(
    (entry): entry is FlightEntry & { rects: { from: FlightRect; to: FlightRect } } =>
      entry.rects !== null,
  );
  if (resolved.length === 0 && impacts.length === 0) return null;
  return (
    <div
      data-card-flights
      className="pointer-events-none fixed inset-0 z-[55] overflow-hidden"
    >
      {resolved.map((entry) => (
        <FlightCard
          key={entry.id}
          entry={entry}
          reduced={reduced}
          timeScale={timeScale}
          onLand={onLand}
        />
      ))}
      {impacts.map((impact) => (
        <ImpactOverlay
          key={impact.id}
          impact={impact}
          reduced={reduced}
          timeScale={timeScale}
        />
      ))}
    </div>
  );
}

function FlightCard({
  entry,
  reduced,
  timeScale,
  onLand,
}: {
  entry: FlightEntry & { rects: { from: FlightRect; to: FlightRect } };
  reduced: boolean;
  timeScale: number;
  onLand: (entry: FlightEntry) => void;
}) {
  const { spec, rects } = entry;
  const { from, to } = rects;
  const geometry = flightGeometry(from, to, spec.arc);
  const delay = (spec.delayMs / 1000) * timeScale;

  return (
    <>
      {spec.effect && !reduced ? (
        <FlightTrail
          from={from}
          geometry={geometry}
          effect={spec.effect}
          delay={delay}
          timeScale={timeScale}
        />
      ) : null}
      <motion.div
        aria-hidden="true"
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
            ? {
                duration: (CARD_FLIGHT_REDUCED_MS / 1000) * timeScale,
                ease: "easeOut",
                delay,
              }
            : {
                ...CARD_FLIGHT_TRANSITION,
                duration: CARD_FLIGHT_DURATION_S * timeScale,
                delay,
                times: [0, 0.45, 1],
              }
        }
        onAnimationComplete={() => onLand(entry)}
      >
        <Card
          cardId={`flight:${entry.id}`}
          face={spec.face}
          showFace={spec.face !== null}
          width={from.width}
        />
      </motion.div>
    </>
  );
}

/**
 * The trailing ribbon behind a correct burn (green) or penalty draw (red).
 * Drawn along the same quadratic arc as the flight and fading as the card
 * lands. Never rendered for reduced motion (no trails).
 */
function FlightTrail({
  from,
  geometry,
  effect,
  delay,
  timeScale,
}: {
  from: FlightRect;
  geometry: FlightGeometry;
  effect: FlightEffect;
  delay: number;
  timeScale: number;
}) {
  const color =
    effect === "correct" ? "var(--color-success)" : "var(--color-danger)";
  const startX = from.x + from.width / 2;
  const startY = from.y + from.height / 2;
  const endX = startX + geometry.dx;
  const endY = startY + geometry.dy;
  const controlX = startX + 2 * geometry.midX - geometry.dx / 2;
  const controlY = startY + 2 * geometry.midY - geometry.dy / 2;
  const path = `M ${startX} ${startY} Q ${controlX} ${controlY} ${endX} ${endY}`;
  const transition = {
    duration: CARD_FLIGHT_DURATION_S * timeScale,
    ease: CARD_FLIGHT_EASE,
    times: [0, 0.9, 1],
    delay,
  };

  return (
    <svg
      aria-hidden="true"
      data-card-trail={effect}
      className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
    >
      <motion.path
        d={path}
        fill="none"
        stroke={color}
        strokeWidth={14}
        strokeLinecap="round"
        style={{ filter: `drop-shadow(0 0 6px ${color})` }}
        initial={{ pathLength: 0, opacity: 0.3 }}
        animate={{ pathLength: [0, 1, 1], opacity: [0.3, 0.18, 0] }}
        transition={transition}
      />
      <motion.path
        d={path}
        fill="none"
        stroke={color}
        strokeWidth={4}
        strokeLinecap="round"
        initial={{ pathLength: 0, opacity: 0.9 }}
        animate={{ pathLength: [0, 1, 1], opacity: [0.9, 0.65, 0] }}
        transition={transition}
      />
    </svg>
  );
}
