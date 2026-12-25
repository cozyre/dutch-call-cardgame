"use client";

import { motion } from "motion/react";
import { Card } from "@/components/card/Card";
import { CARD_SIZES, type CardSize } from "@/components/card/CardBack";
import type { GameView } from "@/game/types";
import { cn } from "@/lib/format";
import { useTranslations } from "next-intl";
import { useMessageFormatter } from "@/i18n/use-message";

interface CenterPilesProps {
  view: GameView;
  desktop: boolean;
  /** Short viewport: S cards so the center row leaves the hand room. */
  compact: boolean;
  /** The active viewer can tap the draw pile to draw. */
  canDraw: boolean;
  onDraw: () => void;
  /**
   * The discard top to render. During an incoming discard flight the board
   * passes the card that was visible before the flight so the pile never
   * goes blank; omitted in the playground (falls back to `view.discardTop`).
   */
  discardTop?: GameView["discardTop"];
  /**
   * A Motion flight is currently carrying the new top card to the pile;
   * hide the landing card (keeping its layout box as the flight target)
   * until the ghost arrives.
   */
  suppressDiscardTop?: boolean;
  /**
   * Replay the draw-pile pop. The board turns this on only when the draw
   * count changes; a step remount alone must not pop the pile.
   */
  popDrawPile?: boolean;
  /** Correct-burn impact: tiny discard-top bump (scale 1 → 1.05 → 1). */
  bumpDiscard?: boolean;
  /** Game-start deal intro: a brief shuffle shake on the draw pile. */
  shuffling?: boolean;
  /** Shuffle shake duration in ms (scaled by the lab's slow-motion toggle). */
  shuffleDurationMs?: number;
}

/**
 * The center of the table: the draw pile (count only, tappable when it is
 * your turn to draw) and the discard pile (top card + count).
 *
 * The focused drawn card is no longer a center slot (Phase 8): it lives in
 * the top-level focus stage (`DrawnCardFocus`), which lifts the top card off
 * this pile, flips it face up and grows it while everything except the hand
 * and turn timer dims and blurs.
 */
export function CenterPiles({
  view,
  desktop,
  compact,
  canDraw,
  onDraw,
  discardTop: discardTopOverride,
  suppressDiscardTop = false,
  popDrawPile = true,
  bumpDiscard = false,
  shuffling = false,
  shuffleDurationMs = 500,
}: CenterPilesProps) {
  // The center piles read as the same card family as the hand: L on desktop,
  // M on mobile, and S on a short phone so both piles plus their captions
  // fit without forcing a page scroll.
  const t = useTranslations("Game.center");
  const format = useMessageFormatter();
  const mobileSize: CardSize = compact ? "S" : "M";
  const pileSize: CardSize = desktop ? "L" : mobileSize;
  const width = CARD_SIZES[pileSize].width;
  const discardTop =
    discardTopOverride !== undefined ? discardTopOverride : view.discardTop;
  const discardFace = discardTop
    ? { rank: discardTop.rank, suit: discardTop.suit }
    : null;
  const drawPopClass = popDrawPile
    ? "animate-pile-pop motion-reduce:animate-none"
    : "";

  return (
    <section
      aria-label={t("region")}
      className={cn(
        "flex w-full items-center justify-center gap-8 rounded-panel bg-raised px-3 md:gap-16 md:px-10 lg:gap-20",
        compact ? "py-1.5" : "py-2.5 md:py-4",
      )}
    >
      <Pile
        caption={format({
          key: "Game.center.draw",
          values: { count: view.drawPileCount },
        })}
      >
        {canDraw ? (
          <button
            type="button"
            onClick={onDraw}
            data-pile="draw"
            aria-label={t("drawCard")}
            className="rounded-card ring-2 ring-oranje ring-offset-2 ring-offset-raised outline-none transition-transform motion-reduce:transition-none hover:brightness-110 active:scale-95 focus-visible:ring-oranje focus-visible:ring-offset-2"
          >
            <div
              key={`draw-${view.drawPileCount}`}
              className={drawPopClass}
            >
              <Card cardId="pile:draw" face={null} width={width} />
            </div>
          </button>
        ) : (
          <div
            data-pile="draw"
            key={`draw-${view.drawPileCount}`}
            className={cn("rounded-card", drawPopClass)}
          >
            <motion.div
              data-draw-deck
              initial={shuffling ? { rotate: 0, x: 0, y: 0 } : false}
              animate={
                shuffling
                  ? {
                      rotate: [0, -3.5, 3.5, -2.5, 2, 0],
                      x: [0, -3, 3, -2, 1.5, 0],
                      y: [0, 1.5, -1.5, 1, -1, 0],
                    }
                  : { rotate: 0, x: 0, y: 0 }
              }
              transition={
                shuffling
                  ? { duration: shuffleDurationMs / 1000, ease: "easeInOut" }
                  : { duration: 0 }
              }
            >
              <Card cardId="pile:draw" face={null} width={width} />
            </motion.div>
          </div>
        )}
      </Pile>

      <Pile caption={desktop ? t("discardPile") : t("discard")}>
        {discardTop && discardFace ? (
          <div
            data-pile="discard"
            key={`discard-${discardTop.cardId}`}
            className={cn(
              "rounded-card",
              suppressDiscardTop && "opacity-0",
              bumpDiscard && "animate-discard-bump motion-reduce:animate-none",
            )}
          >
            <Card
              cardId={discardTop.cardId}
              face={discardFace}
              width={width}
              faceLabel={format({
                key: "Game.center.discardTop",
                values: { rank: discardTop.rank, suit: discardTop.suit },
              })}
            />
          </div>
        ) : (
          <div
            data-pile="discard"
            className="rounded-card border border-dashed border-glaze/40"
            style={{
              width,
              height: CARD_SIZES[pileSize].height,
            }}
            aria-label={t("empty")}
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

