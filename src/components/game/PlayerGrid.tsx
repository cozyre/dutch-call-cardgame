"use client";

import type { ReactNode } from "react";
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
  /** The viewer's latest wrong-match slot — brief danger shake ring. */
  wrongIndex?: number | null;
  /**
   * Slots whose incoming card is still flying in (e.g. a swap-drawn slot);
   * render them hidden while preserving their layout box as the flight
   * target. Appended penalty slots are withheld from the grid entirely by
   * `useOwnGridHolds` until their flight lands.
   */
  hiddenSlots?: ReadonlySet<number>;
  /**
   * Former slot index to reserve with a hidden placeholder after a correct
   * burn (Step 3 gap close). The placeholder sits at the old visual position
   * until the impact hold releases, then the remaining cards slide together.
   */
  gapSlot?: number | null;
  /**
   * Deal-at-start (Step 6): slots whose card has not landed yet. The real
   * `<Card>` stays mounted (hidden) with its opaque cardId while a faint
   * empty-slot outline marks where the card is flying to.
   */
  pendingSlots?: ReadonlySet<number>;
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
  wrongIndex = null,
  hiddenSlots,
  gapSlot = null,
  pendingSlots,
  className,
}: PlayerGridProps) {
  const t = useTranslations("Game.board");
  const { width, height } = CARD_SIZES[size];
  const gapPosition =
    gapSlot === null ? null : Math.min(Math.max(gapSlot, 0), grid.length);

  const cells: ReactNode[] = [];
  for (const entry of grid) {
    if (gapPosition !== null && entry.index === gapPosition) {
      cells.push(
        <div
          key="card-gap-placeholder"
          aria-hidden="true"
          data-card-gap
          style={{ width, height }}
          className="shrink-0"
        />,
      );
    }
    const state = slotStates[entry.index] ?? "idle";
    const pending = pendingSlots?.has(entry.index) ?? false;
    cells.push(
      <div
        key={entry.cardId}
        data-card-player={playerId}
        data-card-id={entry.cardId}
        data-card-index={entry.index}
        style={{ width, height }}
        className={cn(
          "relative shrink-0",
          entry.index === wrongIndex &&
            "animate-wrong-shake motion-reduce:animate-none",
        )}
      >
        {pending ? (
          <div
            aria-hidden="true"
            data-card-placeholder
            className="absolute inset-0 rounded-card border border-dashed border-glaze/30 bg-tile/[0.04]"
          />
        ) : null}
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
          hidden={pending || (hiddenSlots?.has(entry.index) ?? false)}
          disableTransition={pendingSlots !== undefined}
          layout
        />
      </div>,
    );
  }
  if (gapPosition !== null && gapPosition === grid.length) {
    cells.push(
      <div
        key="card-gap-placeholder"
        aria-hidden="true"
        data-card-gap
        style={{ width, height }}
        className="shrink-0"
      />,
    );
  }

  return (
    <div
      className={cn("flex flex-wrap content-start", className)}
      style={{
        gap,
        maxWidth: columns * width + (columns - 1) * gap,
      }}
    >
      {cells}
    </div>
  );
}

/**
 * Invisible layout mirror for a withheld penalty card (Phase 8, Step 5 fix).
 *
 * While the viewer's hand keeps its pre-penalty layout, this absolutely
 * positioned copy of the *future* grid gives the flight a real destination
 * rect without putting any card or flex box into the current hand. Only the
 * target cell carries the landing data attributes resolved by
 * `card-flight-dom.ts`; `invisible` keeps its box measurable while exposing
 * nothing to sight, pointer or assistive tech.
 */
export function GridLandingProbe({
  playerId,
  count,
  targetCell,
  landingIndex,
  size,
  columns,
  gap,
}: {
  playerId: string;
  count: number;
  targetCell: number;
  landingIndex: number;
  size: CardSize;
  columns: number;
  gap: number;
}) {
  const { width, height } = CARD_SIZES[size];
  return (
    <div
      aria-hidden="true"
      data-grid-landing-probe
      className="pointer-events-none invisible absolute inset-x-0 top-0 flex justify-center"
    >
      <div
        className="flex flex-wrap content-start"
        style={{
          gap,
          maxWidth: columns * width + (columns - 1) * gap,
        }}
      >
        {Array.from({ length: count }, (_, cell) => (
          <div
            key={cell}
            className="shrink-0"
            style={{ width, height }}
            {...(cell === targetCell
              ? {
                  "data-card-landing-player": playerId,
                  "data-card-landing-index": landingIndex,
                }
              : {})}
          />
        ))}
      </div>
    </div>
  );
}
