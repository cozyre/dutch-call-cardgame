"use client";

import { useTranslations } from "next-intl";
import { CardSlot } from "./CardSlot";
import { CARD_SIZES, type CardSize } from "@/components/card/CardBack";
import type { GridCardView } from "@/game/types";
import { cn } from "@/lib/format";

interface PlayerGridProps {
  /** Owner of this grid, used as the card-flight / interaction DOM hook. */
  playerId: string;
  /** The viewer's own grid (values may be revealed). */
  grid: GridCardView[];
  size: CardSize;
  columns: number;
  /**
   * Which slots are currently interactive, with the state to render them in.
   * Keys are grid indices; everything else renders idle.
   */
  slotStates?: Record<number, "selectable" | "selected" | "danger" | "muted">;
  /** Slots whose reveal is still within the client display window. */
  faceSlots?: Set<number>;
  onSlotClick?: (index: number) => void;
  /** Accessible verb for a selectable slot ("peek at", "burn", …). */
  actionVerb?: string;
  /** Gap between slots, px. Narrower on mobile to keep the board one screen. */
  gap?: number;
  /** A slot that just arrived (a penalty card) — it drops in immediately. */
  enterIndex?: number | null;
  /** The viewer's latest wrong-match slot — brief danger shake ring. */
  wrongIndex?: number | null;
  /**
   * Slots whose incoming card is still flying in (swap-drawn); render them
   * hidden while preserving their layout box as the flight target.
   */
  hiddenSlots?: ReadonlySet<number>;
  className?: string;
}

/**
 * A card grid: the player's own (interactive, reveals possible). Cards wrap
 * before they shrink — slots keep their fixed size and flow into a new row,
 * so the grid never distorts.
 *
 * Rows are keyed by the opaque `cardId`, never the array index: a burn or
 * penalty re-numbers slots, but the same card keeps its DOM node, layout
 * identity and selection lift.
 */
export function PlayerGrid({
  playerId,
  grid,
  size,
  columns,
  slotStates = {},
  faceSlots,
  onSlotClick,
  actionVerb,
  gap = 12,
  enterIndex = null,
  wrongIndex = null,
  hiddenSlots,
  className,
}: PlayerGridProps) {
  const t = useTranslations("Game.board");
  const { width, height } = CARD_SIZES[size];
  return (
    <div
      className={cn("flex flex-wrap content-start", className)}
      style={{
        gap,
        maxWidth: columns * width + (columns - 1) * gap,
      }}
    >
      {grid.map((entry) => {
        const state = slotStates[entry.index] ?? "idle";
        return (
          <div
            key={entry.cardId}
            data-card-player={playerId}
            data-card-id={entry.cardId}
            data-card-index={entry.index}
            style={{ width, height }}
            className={cn(
              "shrink-0",
              entry.index === enterIndex &&
                "animate-penalty motion-reduce:animate-none",
              entry.index === wrongIndex &&
                "animate-wrong-shake motion-reduce:animate-none",
            )}
          >
            <CardSlot
              card={entry}
              size={size}
              state={state}
              showFace={faceSlots?.has(entry.index) ?? false}
              onClick={onSlotClick ? () => onSlotClick(entry.index) : undefined}
              actionLabel={
                state === "selectable" && actionVerb
                  ? t("cardAction", { verb: actionVerb, index: entry.index + 1 })
                  : undefined
              }
              wrong={entry.index === wrongIndex}
              hidden={hiddenSlots?.has(entry.index) ?? false}
              layout
            />
          </div>
        );
      })}
    </div>
  );
}
