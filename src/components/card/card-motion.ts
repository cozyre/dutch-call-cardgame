import type { Transition } from "motion/react";

/**
 * Shared card-motion tokens (Phase 8). These live in JS because Motion owns
 * the card choreography (3D flip, lift, focus flight, layout slides); the
 * Tailwind `--animate-*` tokens in `globals.css` still own the non-card
 * overlay motion (timer flash, wrong-shake, pop-in, …).
 *
 * All values are read by `<Card>` and the focus stage so timings stay in one
 * place — `DrawnCardFocus` and the motion tests both rely on them.
 */

/** Card aspect ratio (width 92 : height 130 in the SVG view box). */
export const CARD_RATIO = 130 / 92;

/** Face-down → face-up 3D flip (~340 ms). */
export const CARD_FLIP_TRANSITION: Transition = {
  duration: 0.34,
  ease: [0.2, 0.8, 0.2, 1],
};

/** Selection lift on the shared <Card> outer wrapper. */
export const CARD_LIFT_SPRING: Transition = {
  type: "spring",
  stiffness: 420,
  damping: 30,
  mass: 0.7,
};

/**
 * Draw → focus flight (~400 ms spring, slightly under-damped so the card
 * settles with a soft overshoot). The same spring drives the grow/shrink.
 */
export const CARD_FOCUS_SPRING: Transition = {
  type: "spring",
  stiffness: 240,
  damping: 24,
  mass: 0.9,
};

/** Focus card lifts slightly while the cursor hovers it. */
export const CARD_TILT_SPRING: Transition = {
  type: "spring",
  stiffness: 180,
  damping: 22,
  mass: 0.6,
};

/** Max degrees the focused card tilts on desktop. */
export const CARD_TILT_MAX = 7;

/**
 * Home hero fan: cards deal out of a stacked deck with an expo-out glide
 * (no bounce), then face-up hero cards flip after landing.
 */
export const CARD_HERO_DEAL_TRANSITION: Transition = {
  duration: 0.68,
  ease: [0.16, 1, 0.3, 1],
};
/** Time a dealt card takes to settle before a delayed face-up flip starts. */
export const CARD_HERO_FLIP_DELAY_S = 0.42;

/** Discard / swap / opponent card flights (Phase 8, Step 2). */
export const CARD_FLIGHT_DURATION_S = 0.46;
export const CARD_FLIGHT_LIFETIME_MS = 640;
/** Reduced motion: a short ghost fade instead of a spatial throw. */
export const CARD_FLIGHT_REDUCED_MS = 220;
/** Second half of a two-way swap (queen swap / drawn-card swap) starts later. */
export const CARD_FLIGHT_STAGGER_MS = 60;
/**
 * One easing curve per flight segment (source → arc apex → destination).
 * The first segment starts slowly so the card is visibly picked up from its
 * source (draw pile, slot, focus stage) instead of teleporting out of it in
 * the first frames; it keeps moving through the apex and settles gently at
 * the destination.
 */
export const CARD_FLIGHT_EASE: [number, number, number, number][] = [
  [0.35, 0, 0.75, 0.6],
  [0.25, 0.4, 0.35, 1],
];
export const CARD_FLIGHT_TRANSITION: Transition = {
  duration: CARD_FLIGHT_DURATION_S,
  ease: CARD_FLIGHT_EASE,
};

/**
 * Fail-safe lifetime for the focus entrance. The spring settles in ~400 ms;
 * this bound guarantees the input lock releases even if a motion completion
 * callback never fires (tab hidden, interrupted animation, …).
 */
export const FOCUS_ENTERING_MS = 650;

/** Reduced motion: only a short fade plays; lock clears right after it. */
export const FOCUS_ENTERING_REDUCED_MS = 160;
