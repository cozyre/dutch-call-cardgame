"use client";

import { useEffect, useRef, useState } from "react";
import { CardBack } from "@/components/card/CardBack";
import { CardFace } from "@/components/card/CardFace";
import type { GameClient } from "@/lib/client/game-client";
import type { GameEvent, Rank, Suit } from "@/game/types";
import {
  flightDelta,
  flightSpecsForEvent,
  type FlightAnchor,
} from "./card-flights";

interface ResolvedFlight {
  id: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
  face: { rank: Rank; suit: Suit } | null;
  delayMs: number;
  arc: boolean;
}

const FLIGHT_MS = 260;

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
 * it skips rendering entirely when the user prefers reduced motion. Unknown
 * source slots fall back to the acting player's seat rect.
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

    const onEvent = (event: GameEvent) => {
      if (reduced()) return;
      const specs = flightSpecsForEvent(event);
      if (specs.length === 0) return;

      const resolved: ResolvedFlight[] = [];
      for (const spec of specs) {
        const seat = anchorCenter({ kind: "seat", playerId: spec.actorId });
        // A drawn-card slot only exists in the active viewer's projection;
        // fall back to the acting seat for everyone else.
        const from = anchorCenter(spec.from) ?? seat;
        const to = anchorCenter(spec.to) ?? seat;
        if (!from || !to) continue;
        nextId.current += 1;
        resolved.push({
          id: nextId.current,
          from,
          to,
          face: spec.face,
          delayMs: spec.delayMs,
          arc: spec.arc,
        });
      }
      if (resolved.length === 0) return;

      setFlights((current) => [...current, ...resolved]);
      for (const flight of resolved) {
        const timer = setTimeout(() => {
          timers.current.delete(timer);
          setFlights((current) => current.filter((entry) => entry.id !== flight.id));
        }, FLIGHT_MS + flight.delayMs + 80);
        timers.current.add(timer);
      }
    };

    const unsubscribe = client.onEvent(onEvent);
    const activeTimers = timers.current;
    return () => {
      unsubscribe();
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
        const { dx, dy } = flightDelta(flight.from, flight.to);
        return (
          <div
            key={flight.id}
            className={flight.arc ? "animate-card-flight-arc" : "animate-card-flight"}
            style={
              {
                left: flight.from.x,
                top: flight.from.y,
                "--flight-dx": `${dx}px`,
                "--flight-dy": `${dy}px`,
                "--flight-mid-x": `${dx / 2}px`,
                "--flight-mid-y": `${dy / 2 - 24}px`,
                animationDelay: `${flight.delayMs}ms`,
              } as React.CSSProperties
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
