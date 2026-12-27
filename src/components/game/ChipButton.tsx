"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { audioManager } from "@/lib/audio/audioManager";
import { cn } from "@/lib/format";

type ChipVariant = "primary" | "secondary" | "accent";

interface ChipButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ChipVariant;
  children: ReactNode;
}

const VARIANTS: Record<ChipVariant, string> = {
  primary: "bg-oranje text-ink hover:brightness-105 active:brightness-95",
  secondary:
    "border-[1.5px] border-glaze/40 bg-raised text-tile hover:border-tile hover:bg-tile/5",
  accent:
    "border-[1.5px] border-oranje text-oranje hover:bg-oranje/10 active:bg-oranje/20",
};

/**
 * Compact ≥44 px pill for board actions (No match, Dutch Call, Swap /
 * Discard, queen confirm). The big 52 px Button belongs to lobby/dialogs;
 * the table uses chips so the cards stay the primary interaction.
 */
export function ChipButton({
  variant = "secondary",
  className,
  children,
  type = "button",
  onClick,
  ...props
}: ChipButtonProps) {
  return (
    <button
      type={type}
      onClick={(event) => {
        audioManager.playSfx("buttonClick");
        onClick?.(event);
      }}
      className={cn(
        "inline-flex min-h-11 shrink-0 items-center justify-center rounded-pill px-3.5 text-label font-semibold",
        "transition-[filter,background-color,border-color,opacity] duration-150 motion-reduce:transition-none",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oranje",
        "disabled:pointer-events-none disabled:opacity-40",
        VARIANTS[variant],
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
