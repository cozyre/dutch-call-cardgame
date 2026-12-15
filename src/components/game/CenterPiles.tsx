"use client";

import { CARD_SIZES, CardBack } from "@/components/card/CardBack";
import { CardFace } from "@/components/card/CardFace";
import type { CardSize } from "@/components/card/CardBack";
import type { GameView } from "@/game/types";
import { cn } from "@/lib/format";
import { rankLabel } from "./game-ui";

interface CenterPilesProps {
  view: GameView;
  desktop: boolean;
  /** Short viewport: S cards so the center row leaves the hand room. */
  compact: boolean;
  /** Whether the drawn card should be highlighted (active player only). */
  highlightDrawn: boolean;
  /** Whether the drawn-card action sheet is currently open. */
  drawnOpen: boolean;
  /** The active viewer can tap the draw pile to draw. */
  canDraw: boolean;
  onDraw: () => void;
  /** Tapping the drawn card reopens its action sheet if it was dismissed. */
  onOpenDrawn: () => void;
}

/**
 * The center of the table: the draw pile (count only, tappable when it is
 * your turn to draw), the card you drew — visible to you alone, ringed in
 * orange — and the discard pile (top card + count).
 */
export function CenterPiles({
  view,
  desktop,
  compact,
  highlightDrawn,
  drawnOpen,
  canDraw,
  onDraw,
  onOpenDrawn,
}: CenterPilesProps) {
  // The center piles read as the same card family as the hand: L on desktop,
  // M on mobile, and S on a short phone so three piles plus their captions
  // fit without forcing a page scroll.
  const mobileSize: CardSize = compact ? "S" : "M";
  const backSize: CardSize = desktop ? "L" : mobileSize;
  const drawnSize: CardSize = desktop ? "L" : mobileSize;
  const discardSize: CardSize = desktop ? "L" : mobileSize;

  return (
    <section
      aria-label="Center piles"
      className={cn(
        "flex w-full items-center justify-center gap-5 rounded-panel bg-raised px-3 md:gap-12 md:px-10 lg:gap-16",
        compact ? "py-1.5" : "py-2.5 md:py-4",
      )}
    >
      <Pile caption={`Draw · ${view.drawPileCount}`}>
        {canDraw ? (
          <button
            type="button"
            onClick={onDraw}
            data-pile="draw"
            aria-label="Draw a card"
            className="rounded-card ring-2 ring-oranje ring-offset-2 ring-offset-raised outline-none transition-transform hover:brightness-110 active:scale-95 focus-visible:ring-oranje focus-visible:ring-offset-2"
          >
            <div key={`draw-${view.drawPileCount}`} className="animate-pile-pop">
              <CardBack size={backSize} />
            </div>
          </button>
        ) : (
          <div
            data-pile="draw"
            key={`draw-${view.drawPileCount}`}
            className="animate-pile-pop rounded-card"
          >
            <CardBack size={backSize} />
          </div>
        )}
      </Pile>

      {view.drawnCard ? (
        <Pile
          caption={desktop ? "You drew · only you can see it" : "You drew"}
        >
          <button
            type="button"
            onClick={onOpenDrawn}
            data-pile="drawn"
            aria-label="Show drawn card actions"
            aria-expanded={drawnOpen}
            className={cn(
              "rounded-card outline-none transition-transform hover:brightness-110 active:scale-95 focus-visible:ring-2 focus-visible:ring-oranje focus-visible:ring-offset-2 focus-visible:ring-offset-raised",
              highlightDrawn &&
                "ring-2 ring-oranje ring-offset-2 ring-offset-raised",
            )}
          >
            <div
              key={`drawn-${view.drawnCard.rank}-${view.drawnCard.suit}`}
              className="animate-card-zoom"
            >
              <CardFace
                rank={view.drawnCard.rank}
                suit={view.drawnCard.suit}
                size={drawnSize}
                label={`You drew the ${rankLabel(view.drawnCard.rank)} of ${suitName(view.drawnCard.suit)}`}
              />
            </div>
          </button>
        </Pile>
      ) : null}

      <Pile caption={desktop ? "Discard pile" : "Discard"}>
        {view.discardTop ? (
          <div
            data-pile="discard"
            key={`discard-${view.discardPileCount}-${view.discardTop.rank}-${view.discardTop.suit}`}
            className="animate-card-land rounded-card"
          >
            <CardFace
              rank={view.discardTop.rank}
              suit={view.discardTop.suit}
              size={discardSize}
              label={`Discard top: ${rankLabel(view.discardTop.rank)} of ${suitName(view.discardTop.suit)}`}
            />
          </div>
        ) : (
          <div
            data-pile="discard"
            className="rounded-card border border-dashed border-glaze/40"
            style={{
              width: CARD_SIZES[discardSize].width,
              height: CARD_SIZES[discardSize].height,
            }}
            aria-label="The discard pile is empty"
          />
        )}
      </Pile>
    </section>
  );
}

function Pile({ caption, children }: { caption: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-1 md:gap-2">
      {children}
      <p className="text-caption text-glaze">{caption}</p>
    </div>
  );
}

function suitName(suit: string): string {
  switch (suit) {
    case "H":
      return "hearts";
    case "D":
      return "diamonds";
    case "C":
      return "clubs";
    default:
      return "spades";
  }
}
