"use client";

import { CardFace } from "@/components/card/CardFace";
import type { GameView } from "@/game/types";
import { drawnCardSummary } from "./game-ui";
import { ChipButton } from "./ChipButton";

interface DrawnCardOverlayProps {
  view: GameView;
  /** Desktop sizes the preview up and shows the helper line. */
  desktop: boolean;
  /** An action is in flight; lock the chips until the next view/error. */
  pending: boolean;
  onClose: () => void;
  onSwap: () => void;
  onDiscard: () => void;
}

/**
 * The drawn-card sheet: only the active viewer ever receives `drawnCard`.
 * On mobile it sits in the status strip directly above the hand (never
 * covering the cards); on desktop it is a compact anchored panel. Tapping a
 * hand card selects it (server-held `selectedIndex`) and the primary chip
 * becomes "Swap with this card". Tapping the center drawn card reopens it.
 */
export function DrawnCardOverlay({
  view,
  desktop,
  pending,
  onClose,
  onSwap,
  onDiscard,
}: DrawnCardOverlayProps) {
  const drawn = view.drawnCard;
  if (!drawn || view.stepKind !== "awaitChoice" || view.turnPlayerId !== view.youId) {
    return null;
  }

  const selected = view.selectedIndex !== null;

  return (
    <section
      aria-label="Drawn card actions"
      aria-live="polite"
      aria-busy={pending}
      className="relative mx-auto w-full max-w-[560px] rounded-panel border border-oranje/30 bg-raised p-2 md:p-3"
    >
      <button
        type="button"
        aria-label="Hide drawn card actions"
        onClick={onClose}
        className="absolute right-1.5 top-1.5 inline-flex h-11 w-11 items-center justify-center rounded-pill text-glaze transition-colors hover:bg-tile/5 hover:text-tile focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oranje"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
        >
          <path d="m6 6 12 12M18 6 6 18" />
        </svg>
      </button>

      <div className="flex items-center gap-2 md:gap-4">
        <div
          key={`${drawn.rank}-${drawn.suit}`}
          className="shrink-0 animate-card-zoom rounded-card"
        >
          <CardFace rank={drawn.rank} suit={drawn.suit} size={desktop ? "M" : "S"} />
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate pr-8 text-label font-semibold text-tile md:pr-9 md:text-h2">
            {drawnCardSummary(drawn.rank, drawn.suit, drawn.value)}
          </p>
          <p className="hidden text-caption text-glaze md:block">
            Only you can see it. Tap a card in your grid to select it for a swap.
          </p>
          <div className="mt-1.5 flex items-center gap-2 md:mt-2">
            <ChipButton
              variant="primary"
              onClick={onSwap}
              disabled={pending || !view.canSwapDrawn || view.selectedIndex === null}
              className="min-w-0 flex-1 md:flex-none md:px-5"
              aria-label={
                selected
                  ? `Swap drawn card with card ${view.selectedIndex! + 1}`
                  : "Select a hand card to swap"
              }
            >
              <span className="truncate">
                {selected ? "Swap with this card" : "Swap"}
              </span>
            </ChipButton>
            <ChipButton
              variant="secondary"
              onClick={onDiscard}
              disabled={pending || !view.canDiscardDrawn}
              className="min-w-0 flex-1 md:flex-none md:px-5"
            >
              Discard
            </ChipButton>
          </div>
        </div>
      </div>
    </section>
  );
}
