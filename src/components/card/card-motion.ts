import type { Transition } from "motion/react";

/**
 * Shared card-motion tokens. These live in JS because Motion owns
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

/** Discard / swap / opponent card flights. */
export const CARD_FLIGHT_DURATION_S = 0.46;
export const CARD_FLIGHT_LIFETIME_MS = 640;
/** Reduced motion: a short ghost fade instead of a spatial throw. */
export const CARD_FLIGHT_REDUCED_MS = 220;
/** Fail-safe dismiss for the reduced-motion fade (margin over the fade). */
export const CARD_FLIGHT_REDUCED_LIFETIME_MS = CARD_FLIGHT_REDUCED_MS + 160;
/** Second half of a two-way swap (queen swap / drawn-card swap) starts later. */
export const CARD_FLIGHT_STAGGER_MS = 60;

/**
 * Hand gap-close: the reserved slot stays open for the
 * whole correct-guess impact, then disappears and Motion slides the hand shut.
 * Gap-closing / penalty-make-room layout slide (~250 ms).
 */
export const CARD_LAYOUT_TRANSITION: Transition = {
  duration: 0.25,
  ease: [0.2, 0.8, 0.2, 1],
};

/** Correct-guess landing effects. */
export const CARD_IMPACT_WAVE_MS = 700;
/** Glow ring holds ~600 ms (120 ms fade-in + 600 ms hold + ~380 ms fade-out). */
export const CARD_CORRECT_IMPACT_MS = 1_100;
export const CARD_IMPACT_GLOW_HOLD_MS = 600;
/**
 * Discard pile bump on correct-guess impact (scale 1 → 1.05 → 1). Driven by
 * the Tailwind `animate-discard-bump` token in `globals.css`; this duration is
 * the matching cleanup window for the class.
 */
export const CARD_DISCARD_BUMP_MS = 260;

/** Penalty-draw landing pulse: 3 pulses then fade out. */
export const CARD_PENALTY_PULSE_MS = 1_500;
export const CARD_PENALTY_IMPACT_MS = 1_800;

/** Reduced motion: no trail/wave/pulse — a simple glow fades in and out. */
export const CARD_IMPACT_REDUCED_MS = 900;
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

/** Game-start deal flight: gentle arc, brief settle. */
export const DEAL_FLIGHT_EASE: [number, number, number, number] = [
  0.22, 0.8, 0.25, 1,
];
/** Draw-pile shuffle shake before the first card leaves (normal motion). */
export const DEAL_INTRO_MS = 500;
/** One card's flight from the draw pile to its hand/seat slot. */
export const DEAL_FLIGHT_MS = 400;
/** Default gap between consecutive card flights. */
export const DEAL_STAGGER_MS = 80;
/** Hold after the last card lands before the timer/turn indicator fades in. */
export const DEAL_END_PAUSE_MS = 300;
/** Fade-in of the timer / active-turn indicator when the deal finishes. */
export const DEAL_REVEAL_MS = 260;
/** Reduced motion: skip flights, fade the completed hands in together. */
export const DEAL_REDUCED_FADE_MS = 300;
/**
 * Target ceiling for the whole deal gesture (~2.5 s). The default 3-player
 * game (18 cards) fits with the full 80 ms stagger at ~2.56 s; larger counts
 * shrink the stagger to stay inside the budget.
 */
export const DEAL_TOTAL_BUDGET_MS = 2_600;
/** Card scales up slightly on landing before settling to 1.04 → 1. */
export const CARD_DEAL_LAND_SCALE = 1.04;
/** Max degrees a dealt card tilts toward its destination. */
export const CARD_DEAL_ROTATION_MAX = 7;

/**
 * Fail-safe lifetime for the focus entrance. The spring settles in ~400 ms;
 * this bound guarantees the input lock releases even if a motion completion
 * callback never fires (tab hidden, interrupted animation, …).
 */
export const FOCUS_ENTERING_MS = 650;

/** Reduced motion: only a short fade plays; lock clears right after it. */
export const FOCUS_ENTERING_REDUCED_MS = 160;
