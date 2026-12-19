"use client";

import type { GameView, Target } from "@/game/types";
import { statusCopy } from "./game-ui";
import { ChipButton } from "./ChipButton";

interface StatusStripProps {
  view: GameView;
  queenPicks: Target[];
  /** Busy (pending action or card animation) — hold the chips until it clears. */
  pending: boolean;
  onDutchCall: () => void;
  onQueenSwap: () => void;
  onDeclineQueen: () => void;
}

/**
 * The compact context bar above the hand: what is happening / what to do,
 * plus only the small chips that cannot live on a card or pile (Dutch Call,
 * queen confirm / skip). The draw pile and cards own the primary
 * interactions; the match window uses <MatchBanner>, and the drawn-card
 * actions live in the focus stage (`DrawnCardFocus`).
 */
export function StatusStrip({
  view,
  queenPicks,
  pending,
  onDutchCall,
  onQueenSwap,
  onDeclineQueen,
}: StatusStripProps) {
  if (view.stepKind === "matchWindow") return null;

  const copy = statusCopy(view, queenPicks);
  const showDutch = view.canDutchCall;
  const queenResolver =
    view.stepKind === "awaitQueenSwap" && view.queenResolverId === view.youId;

  if (!copy && !showDutch && !queenResolver) return null;

  return (
    <section
      aria-label="Turn status"
      className="mx-auto flex min-h-11 w-full max-w-[720px] items-center gap-2 rounded-panel bg-raised px-3 py-2 md:px-4"
    >
      {copy ? (
        <p
          aria-live="polite"
          className="min-w-0 flex-1 text-caption leading-4 text-glaze md:text-label md:leading-5"
        >
          {copy}
        </p>
      ) : (
        <span className="min-w-0 flex-1" />
      )}

      <div className="flex shrink-0 items-center gap-1.5">
        {showDutch ? (
          <ChipButton variant="accent" onClick={onDutchCall} disabled={pending}>
            Dutch Call
          </ChipButton>
        ) : null}
        {queenResolver ? (
          <>
            <ChipButton
              variant="primary"
              onClick={onQueenSwap}
              disabled={pending || queenPicks.length !== 2}
              aria-label="Swap the two selected cards"
            >
              Swap cards
            </ChipButton>
            <ChipButton
              variant="secondary"
              onClick={onDeclineQueen}
              disabled={pending}
            >
              Skip
            </ChipButton>
          </>
        ) : null}
      </div>
    </section>
  );
}
