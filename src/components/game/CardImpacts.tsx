"use client";

import { motion } from "motion/react";
import { useTranslations } from "next-intl";
import { CARD_IMPACT_WAVE_MS } from "@/components/card/card-motion";
import { cn } from "@/lib/format";
import {
  impactAnimationFor,
  type CardImpact,
} from "./card-impact";

/**
 * Landing effects for correct burns and penalty draws.
 *
 * Correct: an expanding green radial wave (ring + soft gradient, scale
 * 0.3 → 3, opacity → 0 over ~700 ms) plus a green glow ring that holds ~600 ms
 * before fading. Penalty: a red glow ring around the new card pulses three
 * times over ~1.5 s then fades. The short text label ("Correct" / "+1 card")
 * ensures the meaning never relies on colour alone; the shapes also differ
 * (one expanding wave vs. repeating pulses).
 *
 * Reduced motion renders no wave and no pulse — just a plain glow fading in
 * and out (and the label). Positioned in viewport coordinates inside the
 * fixed flight layer.
 */
export function ImpactOverlay({
  impact,
  reduced,
  timeScale = 1,
}: {
  impact: CardImpact;
  reduced: boolean;
  timeScale?: number;
}) {
  const t = useTranslations("Game.impact");
  const { rect, effect } = impact;
  const animation = impactAnimationFor(effect, reduced);
  const label = effect === "correct" ? t("correct") : t("penalty");
  const color = effect === "correct" ? "var(--color-success)" : "var(--color-danger)";
  const glow =
    effect === "correct"
      ? "color-mix(in srgb, var(--color-success) 75%, transparent)"
      : "color-mix(in srgb, var(--color-danger) 80%, transparent)";
  const waveSize = Math.max(rect.width, rect.height, 48);

  return (
    <div
      data-card-impact={effect}
      className="pointer-events-none absolute"
      style={{
        left: rect.x,
        top: rect.y,
        width: rect.width,
        height: rect.height,
      }}
    >
      {effect === "correct" && !reduced ? (
        <motion.div
          aria-hidden="true"
          data-impact-wave
          className="pointer-events-none absolute top-1/2 left-1/2 rounded-full border-2"
          style={{
            width: waveSize,
            height: waveSize,
            marginLeft: -waveSize / 2,
            marginTop: -waveSize / 2,
            borderColor: color,
            background:
              "radial-gradient(circle, color-mix(in srgb, var(--color-success) 50%, transparent) 0%, transparent 70%)",
            boxShadow:
              "0 0 18px color-mix(in srgb, var(--color-success) 55%, transparent)",
          }}
          initial={{ scale: 0.3, opacity: 0.9 }}
          animate={{ scale: 3, opacity: 0 }}
          transition={{
            duration: (CARD_IMPACT_WAVE_MS / 1000) * timeScale,
            ease: "easeOut",
          }}
        />
      ) : null}
      <motion.div
        aria-hidden="true"
        data-impact-glow={effect}
        className="pointer-events-none absolute inset-0 rounded-card border-2"
        style={{
          borderColor: color,
          boxShadow: `0 0 22px 6px ${glow}`,
        }}
        initial={{
          opacity: 0,
          ...(animation.scale ? { scale: animation.scale[0] } : {}),
        }}
        animate={{
          opacity: animation.opacity,
          ...(animation.scale ? { scale: animation.scale } : {}),
        }}
        transition={{
          duration: (animation.durationMs / 1000) * timeScale,
          times: animation.times,
          ease: "easeInOut",
        }}
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-full mb-1.5 flex justify-center">
        <motion.span
          data-impact-label
          className={cn(
            "whitespace-nowrap rounded-pill border bg-ink/95 px-2.5 py-0.5 text-caption font-semibold shadow-lg shadow-ink/50",
            effect === "correct"
              ? "border-success/70 text-success"
              : "border-danger/70 text-danger",
          )}
          initial={{ opacity: 0 }}
          animate={{ opacity: animation.labelOpacity }}
          transition={{
            duration: (animation.durationMs / 1000) * timeScale,
            times: animation.labelTimes,
            ease: "easeInOut",
          }}
        >
          {label}
        </motion.span>
      </div>
    </div>
  );
}
