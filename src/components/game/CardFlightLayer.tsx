"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { CardBack } from "@/components/card/CardBack";
import { CardFace } from "@/components/card/CardFace";
import { cn } from "@/lib/format";
import type { GameClient } from "@/lib/client/game-client";
import type { GameEvent, Rank, Suit } from "@/game/types";
import {
  flightDelta,
  flightSpecsForEvent,
  type FlightAnchor,
  type FlightSpec,
} from "./card-flights";

interface ResolvedFlight {
  id: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
  face: { rank: Rank; suit: Suit } | null;
  delayMs: number;
  arc: boolean;
}

// Longest flight (380 ms) + stagger (40 ms) + a small paint margin.
const FLIGHT_LIFETIME_MS = 480;

function rectCenter(rect: DOMRect): { x: number; y: number } {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function anchorElement(anchor: FlightAnchor): Element | null {
  if (anchor.kind === "pile") {
    return document.querySelector(`[data-pile="${anchor.pile}"]`);
  }
  if (anchor.kind === "seat") {
    return (
      document.querySelector(`[data-seat-player="${anchor.playerId}"]`) ??
      document.querySelector(`[data-own-hand]`)
    );
  }
  return (
    document.querySelector(
      `[data-card-player="${anchor.playerId}"][data-card-index="${anchor.cardIndex}"]`,
    ) ??
    document.querySelector(`[data-seat-player="${anchor.playerId}"]`)
  );
}

function anchorCenter(anchor: FlightAnchor): { x: number; y: number } | null {
  const element = anchorElement(anchor);
  if (!element) return null;
  return rectCenter(element.getBoundingClientRect());
}

/**
 * Fixed-position ghost-card layer for the table's server-event motion. It
 * subscribes to `client.onEvent` directly so every flight is triggered by an
 * event that arrived after mount (never by an initial view or reconnect), and
 * it skips rendering entirely when the user prefers reduced motion.
 *
 * It lives above `GameSurface` (which remounts on every step change) so a
 * flight triggered by an event is not destroyed by the view update that lands
 * with or just after it. Anchors resolve against the DOM at event time; if an
 * endpoint has not been committed yet (e.g. the drawn pile that appears with
 * the new view), it retries on the next animation frame. Unknown source slots
 * fall back to the acting player's seat/own-hand rect.
 */
export function CardFlightLayer({ client }: { client: GameClient }) {
  const [flights, setFlights] = useState<ResolvedFlight[]>([]);
  const nextId = useRef(0);
  const timers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  useEffect(() => {
    const reduced = () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let disposed = false;
    const frames = new Set<number>();

    const buildFlight = (
      spec: FlightSpec,
      from: { x: number; y: number },
      to: { x: number; y: number },
    ): ResolvedFlight => {
      nextId.current += 1;
      return {
        id: nextId.current,
        from,
        to,
        face: spec.face,
        delayMs: spec.delayMs,
        arc: spec.arc,
      };
    };

    const appendFlights = (resolved: ResolvedFlight[]) => {
      if (disposed || resolved.length === 0) return;
      setFlights((current) => [...current, ...resolved]);
      for (const flight of resolved) {
        const timer = setTimeout(() => {
          timers.current.delete(timer);
          if (!disposed) {
            setFlights((current) =>
              current.filter((entry) => entry.id !== flight.id),
            );
          }
        }, FLIGHT_LIFETIME_MS + flight.delayMs);
        timers.current.add(timer);
      }
    };

    const resolveFlights = (specs: FlightSpec[], allowDeferred: boolean) => {
      if (disposed) return;
      const resolved: ResolvedFlight[] = [];
      const deferred: FlightSpec[] = [];
      for (const spec of specs) {
        const seat = anchorCenter({ kind: "seat", playerId: spec.actorId });
        const from = anchorCenter(spec.from);
        const to = anchorCenter(spec.to);
        if ((!from || !to) && allowDeferred) {
          deferred.push(spec);
          continue;
        }
        const fallbackFrom = from ?? seat;
        const fallbackTo = to ?? seat;
        if (!fallbackFrom || !fallbackTo) continue;
        resolved.push(buildFlight(spec, fallbackFrom, fallbackTo));
      }
      appendFlights(resolved);
      if (deferred.length > 0) {
        const frame = requestAnimationFrame(() => {
          frames.delete(frame);
          resolveFlights(deferred, false);
        });
        frames.add(frame);
      }
    };

    const onEvent = (event: GameEvent) => {
      if (reduced()) return;
      const specs = flightSpecsForEvent(event);
      if (specs.length === 0) return;
      resolveFlights(specs, true);
    };

    const unsubscribe = client.onEvent(onEvent);
    const activeTimers = timers.current;
    return () => {
      disposed = true;
      unsubscribe();
      for (const frame of frames) cancelAnimationFrame(frame);
      frames.clear();
      for (const timer of activeTimers) clearTimeout(timer);
      activeTimers.clear();
    };
  }, [client]);

  if (flights.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    >
      {flights.map((flight) => {
        const { dx, dy, distance } = flightDelta(flight.from, flight.to);
        // A longer throw lifts higher; short swaps still get a clear arc.
        const lift = Math.min(150, Math.max(48, distance * 0.18 + 24));
        const rotation = dx >= 0 ? 18 : -18;
        return (
          <div
            key={flight.id}
            className={cn(
              "will-change-transform drop-shadow-[0_12px_18px_rgba(8,16,40,0.55)]",
              flight.arc
                ? "animate-card-flight-arc motion-reduce:animate-none"
                : "animate-card-flight motion-reduce:animate-none",
            )}
            style={
              {
                left: flight.from.x,
                top: flight.from.y,
                "--flight-dx": `${dx}px`,
                "--flight-dy": `${dy}px`,
                "--flight-mid-x": `${dx / 2}px`,
                "--flight-mid-y": `${dy / 2 - lift}px`,
                "--flight-rot": `${rotation}deg`,
                animationDelay: `${flight.delayMs}ms`,
              } as CSSProperties
            }
          >
            {flight.face ? (
              <CardFace
                rank={flight.face.rank}
                suit={flight.face.suit}
                size="M"
                label=""
              />
            ) : (
              <CardBack size="M" />
            )}
          </div>
        );
      })}
    </div>
  );
}
