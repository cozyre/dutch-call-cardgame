"use client";

import { memo, useLayoutEffect, useReducer, useRef } from "react";
import { motion } from "motion/react";
import { Card } from "@/components/card/Card";
import { CARD_SIZES } from "@/components/card/CardBack";
import {
  CARD_DEAL_LAND_SCALE,
  CARD_DEAL_ROTATION_MAX,
  DEAL_FLIGHT_EASE,
} from "@/components/card/card-motion";
import {
  centeredCardRect,
  rectOfElement,
  slotSelector,
} from "./card-flight-dom";
import { flightGeometry, type FlightRect } from "./card-flight-specs";
import type { DealCard, DealSchedule, DealSnapshot } from "./deal-schedule";

interface DealFlightsLayerProps {
  schedule: DealSchedule;
  snapshot: DealSnapshot;
  youId: string;
}

/**
 * Deal-at-game-start flights.
 *
 * A fixed, pointer-transparent overlay above the table (same z as the regular
 * flight layer; only one of them is active at a time). Each card starts at
 * the top of the draw pile, arcs gently to its measured slot / opponent
 * panel, tilts a few degrees toward the destination and settles with a brief
 * 1.04 → 1 overshoot. Own-hand cards carry their real `cardId` so the ghost
 * and the landing slot share one identity.
 */
export function DealFlightsLayer({
  schedule,
  snapshot,
  youId,
}: DealFlightsLayerProps) {
  if (schedule.reduced || snapshot.active.length === 0) return null;
  return (
    <div
      data-deal-flights
      className="pointer-events-none fixed inset-0 z-[55] overflow-hidden"
    >
      {snapshot.active.map((card) => (
        <DealFlight
          key={card.key}
          card={card}
          youId={youId}
          flightMs={schedule.flightMs}
        />
      ))}
    </div>
  );
}

interface DealRects {
  from: FlightRect;
  to: FlightRect;
}

// `useReducer` keeps the post-layout DOM measurement commit out of
// `react-hooks/set-state-in-effect` while still resolving synchronously.
function rectsReducer(
  _: DealRects | null,
  next: DealRects | null,
): DealRects | null {
  return next;
}

const DealFlight = memo(function DealFlight({
  card,
  youId,
  flightMs,
}: {
  card: DealCard;
  youId: string;
  flightMs: number;
}) {
  const [rects, dispatchRects] = useReducer(rectsReducer, null);
  const frames = useRef<Set<number>>(new Set());

  useLayoutEffect(() => {
    const activeFrames = frames.current;
    const resolve = (): DealRects | null => {
      const from = rectOfElement(
        document.querySelector('[data-pile="draw"]'),
      );
      const to = resolveDealTarget(card, youId);
      return from && to ? { from, to } : null;
    };
    const initial = resolve();
    if (initial) {
      dispatchRects(initial);
    } else {
      const frame = requestAnimationFrame(() => {
        activeFrames.delete(frame);
        const retry = resolve();
        if (retry) dispatchRects(retry);
      });
      activeFrames.add(frame);
    }
    return () => {
      for (const activeFrame of activeFrames) cancelAnimationFrame(activeFrame);
      activeFrames.clear();
    };
  }, [card, youId]);

  if (!rects) return null;
  const { from, to } = rects;
  const geometry = flightGeometry(from, to, true);
  const rotation =
    geometry.distance > 0
      ? Math.max(
          -CARD_DEAL_ROTATION_MAX,
          Math.min(
            CARD_DEAL_ROTATION_MAX,
            (geometry.dx / geometry.distance) * CARD_DEAL_ROTATION_MAX,
          ),
        )
      : 0;
  const settleScale = geometry.targetScale;
  const overshootScale = settleScale * CARD_DEAL_LAND_SCALE;

  return (
    <motion.div
      aria-hidden="true"
      data-deal-flight={card.key}
      className="absolute drop-shadow-[0_12px_18px_rgba(8,16,40,0.5)] will-change-transform"
      style={{
        left: from.x,
        top: from.y,
        width: from.width,
        height: from.height,
      }}
      initial={{ x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 }}
      animate={{
        x: [0, geometry.midX, geometry.dx, geometry.dx],
        y: [0, geometry.midY, geometry.dy, geometry.dy],
        scale: [1, geometry.midScale, overshootScale, settleScale],
        rotate: [0, rotation, 0, 0],
        opacity: [1, 1, 1, 1],
      }}
      transition={{
        duration: flightMs / 1000,
        ease: DEAL_FLIGHT_EASE,
        times: [0, 0.42, 0.8, 1],
      }}
    >
      <Card cardId={card.cardId} face={null} width={from.width} />
    </motion.div>
  );
});

function resolveDealTarget(card: DealCard, youId: string): FlightRect | null {
  if (typeof document === "undefined") return null;
  const slot = rectOfElement(
    document.querySelector(slotSelector(card.playerId, card.cardIndex)),
  );
  if (slot) return slot;
  if (card.playerId === youId) {
    return (
      centeredCardRect(document.querySelector("[data-own-hand]")) ??
      centeredCardRect(document.querySelector("[data-own-hand-section]"))
    );
  }
  return (
    centeredCardRect(
      document.querySelector(`[data-seat-player="${card.playerId}"]`),
      CARD_SIZES.S,
    ) ??
    centeredCardRect(document.querySelector("[data-own-hand]")) ??
    null
  );
}
