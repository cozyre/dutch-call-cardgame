"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/format";
import { Card } from "@/components/card/Card";
import { CARD_SIZES } from "@/components/card/CardBack";
import type { CardSize } from "@/components/card/CardBack";
import type { GridCardView } from "@/game/types";

type SlotState = "idle" | "selectable" | "selected" | "danger" | "muted";

interface CardSlotProps {
  card: GridCardView;
  size: CardSize;
  state?: SlotState;
  /** The face is shown only while a peek reveal is live for this slot. */
  showFace: boolean;
  onClick?: () => void;
  /** Accessible label for the interactive slot (state-dependent). */
  actionLabel?: string;
  /** This slot was the viewer's latest wrong match — brief danger ring. */
  wrong?: boolean;
  /** Hide the card while its incoming flight is still on the way. */
  hidden?: boolean;
  /** Disable opacity/box-shadow transitions (deal slots appear without a fade). */
  disableTransition?: boolean;
  /** Enable Motion layout animation for this card's outer wrapper. */
  layout?: boolean;
}

/**
 * One grid slot, rendered through the shared `<Card>` (Phase 8).
 *
 * Face-down until a server reveal says otherwise; the inner 3D flip plays
 * when the face appears. The orange ring marks the selected/advancing
 * interaction (the selected card also lifts), the danger ring marks a
 * wrong-burn penalty, and muted deactivates an already-used slot. Keying and
 * layout identity come from the opaque `card.cardId`, never the slot index.
 */
export function CardSlot({
  card,
  size,
  state = "idle",
  showFace,
  onClick,
  actionLabel,
  wrong = false,
  hidden = false,
  disableTransition = false,
  layout = false,
}: CardSlotProps) {
  const t = useTranslations("Game.board");
  const interactive = state === "selectable" || state === "selected";
  const face =
    showFace && card.revealed
      ? { rank: card.revealed.rank, suit: card.revealed.suit }
      : null;

  const className = cn(
    "outline-none",
    !disableTransition &&
      "transition-[box-shadow,opacity] duration-150 motion-reduce:transition-none",
    state === "selectable" && "cursor-pointer hover:brightness-110",
    state === "selected" && "ring-2 ring-oranje ring-offset-2 ring-offset-ink",
    state === "danger" && "ring-2 ring-danger ring-offset-2 ring-offset-ink",
    state === "muted" && "opacity-40",
    wrong && "ring-2 ring-danger ring-offset-2 ring-offset-ink",
    hidden && "pointer-events-none opacity-0",
    interactive &&
      "focus-visible:ring-2 focus-visible:ring-oranje focus-visible:ring-offset-2 focus-visible:ring-offset-ink",
  );

  const shared = {
    cardId: card.cardId,
    face,
    showFace: face !== null,
    width: CARD_SIZES[size].width,
    layout,
    layoutId: layout ? `card:${card.cardId}` : undefined,
    lifted: state === "selected",
    className,
  };

  if (!interactive || !onClick) {
    return <Card {...shared} />;
  }

  return (
    <Card
      {...shared}
      onClick={onClick}
      actionLabel={actionLabel ?? t("selectCard")}
      pressed={state === "selected"}
    />
  );
}
