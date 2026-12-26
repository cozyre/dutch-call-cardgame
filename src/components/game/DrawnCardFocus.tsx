"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion, useReducedMotion, useSpring } from "motion/react";
import { Card } from "@/components/card/Card";
import {
  CARD_FOCUS_SPRING,
  CARD_TILT_MAX,
  CARD_TILT_SPRING,
  FOCUS_ENTERING_MS,
  FOCUS_ENTERING_REDUCED_MS,
} from "@/components/card/card-motion";
import type { GameView } from "@/game/types";
import { audioManager } from "@/lib/audio/audioManager";
import { useMessageFormatter } from "@/i18n/use-message";
import { useLiveText } from "@/i18n/use-live-text";
import { messageId } from "@/i18n/messages";
import { ChipButton } from "./ChipButton";
import { focusGeometry, type FocusGeometry } from "./card-focus-geometry";
import type { FlightRect } from "./card-flight-specs";

interface DrawnCardFocusProps {
  view: GameView;
  /** Non-null drawn card of the active viewer (awaitChoice). */
  drawn: NonNullable<GameView["drawnCard"]>;
  /** True when this focus opened because the viewer just tapped the draw pile. */
  entering: boolean;
  /** An action is in flight; lock Swap/Discard until the next view/error. */
  busy: boolean;
  onSwap: () => void;
  onDiscard: () => void;
  /** Fires once the entrance animation is over (or immediately if settled). */
  onEnterSettled: () => void;
  /**
   * Reports the settled card's final rect so a discard triggered by the turn
   * timeout still has a flight source after the stage unmounts.
   */
  onFocusRect?: (rect: FlightRect) => void;
}

interface StageLayout {
  geometry: FocusGeometry;
  /** Start offset / scale from the draw pile's top card to the focus card. */
  from: { dx: number; dy: number; scale: number };
}

/**
 * The draw → focus stage.
 *
 * When the active viewer taps the draw pile, this top-level (unclipped, above
 * the scrolling table) layer:
 *  - dims and blurs the table with a scrim (the hand and turn timer are
 *    elevated above it by GameSurface / GameHeader);
 *  - lifts the top card off the draw pile, flips it face up (inner rotateY)
 *    and springs it to ~60vw / max 320 px while the table is dimmed;
 *  - shows "4 of hearts, 4 points" with Swap and Discard;
 *  - tilts the settled card slightly toward the cursor on fine-pointer
 *    desktops (off for touch and reduced motion).
 *
 * Server authority is unchanged: Swap/Discard call the same actions and the
 * view remains the truth. Reduced motion swaps the flight/flip for a short
 * fade (MotionConfig reducedMotion="user" + the hook below).
 */
export function DrawnCardFocus({
  view,
  drawn,
  entering,
  busy,
  onSwap,
  onDiscard,
  onEnterSettled,
  onFocusRect,
}: DrawnCardFocusProps) {
  const format = useMessageFormatter();
  const reduced = useReducedMotion() === true;
  const faceLabel = format({
    key: "Cards.faceLabel",
    values: { rank: drawn.rank, suit: drawn.suit },
  });
  const summaryMessage = {
    key: "Game.drawn.summary",
    values: { rank: drawn.rank, suit: drawn.suit, value: drawn.value },
  } as const;
  const summary = format(summaryMessage);
  const liveSummary = useLiveText(messageId(summaryMessage), summary);
  const [layout, setLayout] = useState<StageLayout | null>(null);
  // Capture the entrance flag at mount: the parent clears its "draw just
  // sent" state once the flight settles, which must not restart the stage.
  const [playEntrance] = useState(entering);
  // "entering" until the draw flight settles; "open" once the card can tilt.
  const [phase, setPhase] = useState<"entering" | "open">(
    playEntrance ? "entering" : "open",
  );

  const tiltX = useSpring(0, CARD_TILT_SPRING);
  const tiltY = useSpring(0, CARD_TILT_SPRING);
  const onFocusRectRef = useRef(onFocusRect);
  useEffect(() => {
    onFocusRectRef.current = onFocusRect;
  });

  // Measure the free band between the header/turn timer and the hand, plus
  // the draw pile's current centre for the flight start. Runs before paint.
  useLayoutEffect(() => {
    const measure = () => {
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const header = document.querySelector("[data-game-header]");
      const hand = document.querySelector("[data-own-hand-section]");
      const draw = document.querySelector('[data-pile="draw"]');
      const bandTop = header ? header.getBoundingClientRect().bottom + 8 : 64;
      const bandBottom = hand ? hand.getBoundingClientRect().top - 8 : vh - 180;
      const geometry = focusGeometry({
        viewportWidth: vw,
        viewportHeight: vh,
        bandTop,
        bandBottom,
      });
      onFocusRectRef.current?.({
        x: geometry.centerX - geometry.width / 2,
        y: geometry.top,
        width: geometry.width,
        height: geometry.height,
      });
      let dx = 0;
      let dy = 0;
      let scale = 1;
      if (playEntrance && draw) {
        const rect = draw.getBoundingClientRect();
        dx = rect.left + rect.width / 2 - geometry.centerX;
        dy = rect.top + rect.height / 2 - geometry.cardCenterY;
        scale = rect.width / geometry.width;
      }
      setLayout({ geometry, from: { dx, dy, scale } });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [playEntrance, view.myGrid.length]);

  // Hand the "entrance finished" signal back to the board's input lock.
  const onSettledRef = useRef(onEnterSettled);
  useEffect(() => {
    onSettledRef.current = onEnterSettled;
  });
  useEffect(() => {
    if (phase === "open") {
      onSettledRef.current();
      return;
    }
    // Fail-safe in case the spring's completion callback never fires.
    const timer = window.setTimeout(
      () => setPhase("open"),
      reduced ? FOCUS_ENTERING_REDUCED_MS : FOCUS_ENTERING_MS,
    );
    return () => window.clearTimeout(timer);
  }, [phase, reduced]);
  // If the stage unmounts mid-entrance (turn timeout), still release the
  // board's entrance lock.
  useEffect(() => () => onSettledRef.current(), []);

  // Desktop-only cursor tilt: the settled card leans toward the pointer.
  // rAF-throttled; off for touch, coarse pointers and reduced motion.
  useEffect(() => {
    if (phase !== "open" || reduced || !layout) return;
    if (typeof window.matchMedia !== "function") return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const { geometry } = layout;
    let frame = 0;
    let nextX = 0;
    let nextY = 0;
    const apply = () => {
      frame = 0;
      tiltX.set(nextX);
      tiltY.set(nextY);
    };
    const onMove = (event: PointerEvent) => {
      const nx = Math.max(
        -1,
        Math.min(1, (event.clientX - geometry.centerX) / (geometry.width / 2)),
      );
      const ny = Math.max(
        -1,
        Math.min(1, (event.clientY - geometry.cardCenterY) / (geometry.height / 2)),
      );
      nextX = ny * CARD_TILT_MAX;
      nextY = -nx * CARD_TILT_MAX;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (frame) cancelAnimationFrame(frame);
      tiltX.set(0);
      tiltY.set(0);
    };
  }, [phase, reduced, layout, tiltX, tiltY]);

  const settle = useCallback(() => setPhase("open"), []);
  const flipSoundPlayed = useRef(false);
  useEffect(() => {
    if (!playEntrance || flipSoundPlayed.current) return;
    flipSoundPlayed.current = true;
    audioManager.playSfx("cardFlip");
  }, [playEntrance]);
  const settled = phase === "open";
  const controlsDisabled = busy || !settled;
  const selected = view.selectedIndex !== null;
  const geometry = layout?.geometry;

  const cardFlight =
    layout && geometry ? (
      <motion.div
        data-focus-card
        className="pointer-events-none"
        style={{ width: geometry.width, height: geometry.height }}
        initial={
          playEntrance
            ? {
                x: layout.from.dx,
                y: layout.from.dy,
                scale: layout.from.scale,
                opacity: reduced ? 0 : 1,
              }
            : { opacity: 0 }
        }
        animate={{ x: 0, y: 0, scale: 1, opacity: 1 }}
        transition={
          reduced
            ? { duration: FOCUS_ENTERING_REDUCED_MS / 1000 }
            : playEntrance
              ? CARD_FOCUS_SPRING
              : { duration: 0 }
        }
        onAnimationComplete={() => {
          if (playEntrance && phase === "entering") settle();
        }}
      >
        <motion.div
          className="h-full w-full"
          style={{
            rotateX: tiltX,
            rotateY: tiltY,
            transformPerspective: 900,
          }}
        >
          <Card
            cardId={drawn.cardId}
            face={{ rank: drawn.rank, suit: drawn.suit }}
            showFace
            width={geometry.width}
            flipOnMount={playEntrance}
            faceLabel={faceLabel}
          />
        </motion.div>
      </motion.div>
    ) : null;

  return (
    <>
      <motion.div
        aria-hidden="true"
        data-focus-scrim
        className="fixed inset-0 z-30 bg-ink/70 backdrop-blur-[3px]"
        initial={{ opacity: playEntrance ? 0 : 1 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduced ? FOCUS_ENTERING_REDUCED_MS / 1000 : 0.22 }}
      />
      {layout && geometry ? (
        <div
          data-focus-stage
          className="pointer-events-none fixed inset-0 z-50"
        >
          <section
            aria-label={format({ key: "Game.drawn.region" })}
            aria-busy={!settled || busy}
            data-focus-column
            className="absolute flex flex-col items-center"
            style={{
              left: geometry.left,
              top: geometry.top,
              width: geometry.columnWidth,
            }}
          >
            {cardFlight}
            <p
              data-focus-caption
              className="mt-2.5 w-full text-center text-label font-semibold text-tile md:text-body"
            >
              {summary}
            </p>
            <p className="sr-only" aria-live="polite">
              {liveSummary}
            </p>
            <p className="mt-1 hidden text-center text-caption text-glaze md:block">
              {format({ key: "Game.drawn.instruction" })}
            </p>
            <div className="pointer-events-auto mt-2.5 flex w-full items-center justify-center gap-2">
              <ChipButton
                variant="primary"
                onClick={onSwap}
                disabled={
                  controlsDisabled || !view.canSwapDrawn || view.selectedIndex === null
                }
                className="min-h-12 min-w-0 flex-1 md:max-w-[180px]"
                aria-label={
                  selected
                    ? format({
                        key: "Game.drawn.swapAriaSelected",
                        values: { index: view.selectedIndex! + 1 },
                      })
                    : format({ key: "Game.drawn.swapAriaEmpty" })
                }
              >
                <span className="truncate">
                  {format({
                    key: selected
                      ? "Game.drawn.swapWithCard"
                      : "Game.drawn.swap",
                  })}
                </span>
              </ChipButton>
              <ChipButton
                variant="secondary"
                onClick={onDiscard}
                disabled={controlsDisabled || !view.canDiscardDrawn}
                className="min-h-12 min-w-0 flex-1 md:max-w-[180px]"
              >
                {format({ key: "Game.drawn.discard" })}
              </ChipButton>
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}
