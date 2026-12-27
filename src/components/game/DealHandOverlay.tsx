"use client";

import { Card } from "@/components/card/Card";
import { CARD_SIZES, type CardSize } from "@/components/card/CardBack";

interface DealHandOverlayProps {
  /** Total cards in the viewer's final hand layout. */
  cardCount: number;
  /** Slots whose deal flight has landed. */
  landedSlots: ReadonlySet<number>;
  size: CardSize;
  columns: number;
  gap: number;
}

/**
 * Opaque visual copy of the viewer's hand shown over the real grid during the
 * game-start deal. The real cards stay mounted underneath as flight targets
 * and are revealed seamlessly when the overlay unmounts.
 */
export function DealHandOverlay({
  cardCount,
  landedSlots,
  size,
  columns,
  gap,
}: DealHandOverlayProps) {
  const { width, height } = CARD_SIZES[size];
  return (
    <div
      aria-hidden="true"
      data-deal-hand-overlay
      className="pointer-events-none absolute inset-0 z-10 flex justify-center bg-ink"
    >
      <div
        className="flex flex-wrap content-start"
        style={{
          gap,
          maxWidth: columns * width + (columns - 1) * gap,
        }}
      >
        {Array.from({ length: cardCount }, (_, index) => (
          <div
            key={index}
            style={{ width, height }}
            className="relative shrink-0"
          >
            {landedSlots.has(index) ? (
              <Card cardId={`deal-overlay:${index}`} face={null} width={width} />
            ) : (
              <div className="h-full w-full rounded-card border border-dashed border-glaze/30 bg-tile/[0.04]" />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
