"use client";

import type { ReactNode } from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/format";
import type { Rank, Suit } from "@/game/types";
import { CardBack } from "./CardBack";
import { CardFace } from "./CardFace";
import {
  CARD_FLIP_TRANSITION,
  CARD_LAYOUT_TRANSITION,
  CARD_LIFT_SPRING,
  CARD_RATIO,
} from "./card-motion";

export interface CardFaceValue {
  rank: Rank;
  suit: Suit;
}

interface CardBaseProps {
  /**
   * Stable, opaque card identity (from `GameView`). Never an array index and
   * never derived from the card's value. Used as the DOM anchor and, when
   * `layout` is on, as the layout identity.
   */
  cardId: string;
  /**
   * Face content, or `null` when the viewer must not know it. A null face
   * never mounts face art — the back is the only thing in the DOM.
   */
  face: CardFaceValue | null;
  /** Rendered width in px; height follows the 92:130 card ratio. */
  width: number;
  /** Which side is up. Defaults to true when a face is known. */
  showFace?: boolean;
  /** Accessible label for the face; defaults to "7 of hearts". */
  faceLabel?: string;
  /** Enable layout animation on the outer wrapper (gap-closing slides). */
  layout?: boolean;
  /** Shared layout identity; pass `card:${cardId}` to share across surfaces. */
  layoutId?: string;
  /** Selection lift: the outer wrapper rises while true. */
  lifted?: boolean;
  /** How far the card lifts when selected, in px. */
  liftDistance?: number;
  /**
   * Start face-down and flip to the face on mount (the draw → focus reveal).
   * Without it a card mounts with no flip and shows its current face.
   */
  flipOnMount?: boolean;
  /** Seconds to wait before a `flipOnMount` reveal starts (hero fan). */
  flipDelay?: number;
  className?: string;
  /** Extra content rendered inside the interactive hit area (rare). */
  children?: ReactNode;
}

interface StaticCardProps extends CardBaseProps {
  onClick?: undefined;
  actionLabel?: undefined;
  pressed?: undefined;
  disabled?: undefined;
}

interface InteractiveCardProps extends CardBaseProps {
  onClick: () => void;
  /** Accessible name of the tap target ("Select card 3", …). */
  actionLabel: string;
  pressed?: boolean;
  disabled?: boolean;
}

export type CardProps = StaticCardProps | InteractiveCardProps;

/**
 * The one shared card component (Phase 8).
 *
 * Structure, in order:
 *  - outer wrapper: Motion `layout`/`layoutId`, selection lift, DOM anchor
 *    (`data-card-id`), and the interactive tap target when `onClick` is set;
 *  - inner flip element: the 3D `rotateY` between the tile back and the face.
 *
 * The face layer only exists when `face` is provided, so hidden cards ship
 * back art only. Sizes S/M/L and the larger focus card all use this wrapper —
 * the SVG art is fluid and fills whatever width it is given.
 */
export function Card(props: CardProps) {
  const {
    cardId,
    face,
    width,
    showFace,
    faceLabel,
    layout = false,
    layoutId,
    lifted = false,
    liftDistance = 12,
    flipOnMount = false,
    flipDelay = 0,
    className,
    children,
  } = props;

  const height = Math.round(width * CARD_RATIO);
  const faceUp = face !== null && (showFace ?? true);

  const body = (
    <motion.div
      data-card-flip
      className="relative h-full w-full [transform-style:preserve-3d]"
      initial={flipOnMount && faceUp ? { rotateY: 0 } : false}
      animate={{ rotateY: faceUp ? 180 : 0 }}
      transition={
        flipDelay > 0
          ? { ...CARD_FLIP_TRANSITION, delay: flipDelay }
          : CARD_FLIP_TRANSITION
      }
    >
      <div className="absolute inset-0 [backface-visibility:hidden]">
        <CardBack fluid />
      </div>
      {face ? (
        <div className="absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)]">
          <CardFace fluid rank={face.rank} suit={face.suit} label={faceLabel} />
        </div>
      ) : null}
    </motion.div>
  );

  return (
    <motion.div
      layout={layout || undefined}
      layoutId={layoutId}
      data-card-id={cardId}
      data-card-face={faceUp ? "up" : "down"}
      initial={false}
      animate={{ y: lifted ? -liftDistance : 0 }}
      transition={{
        y: CARD_LIFT_SPRING,
        layout: CARD_LAYOUT_TRANSITION,
      }}
      className={cn("relative block shrink-0 rounded-card", className)}
      style={{ width, height }}
    >
      {body}
      {children}
      {/* The tap target is a stable overlay rather than a changing element
          type, so selecting a card lifts the same DOM node instead of
          remounting it. */}
      {props.onClick ? (
        <button
          type="button"
          onClick={props.onClick}
          disabled={props.disabled}
          aria-label={props.actionLabel}
          aria-pressed={props.pressed}
          className="absolute inset-0 z-10 rounded-card outline-none focus-visible:ring-2 focus-visible:ring-oranje focus-visible:ring-offset-2 focus-visible:ring-offset-ink disabled:cursor-default"
        />
      ) : null}
    </motion.div>
  );
}
