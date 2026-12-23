"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import type { Rank, Suit } from "@/game/types";

type LooseTranslator = (key: string, values?: Record<string, unknown>) => string;

export interface CardTerms {
  rankName: (rank: Rank) => string;
  suitName: (suit: Suit) => string;
  cardName: (rank: Rank, suit: Suit) => string;
  faceDown: string;
  faceLabel: (rank: Rank, suit: Suit, value?: number) => string;
}

/** Localized spoken card terms; the card art itself stays language-neutral. */
export function useCardTerms(): CardTerms {
  const cards = useTranslations("Cards") as unknown as LooseTranslator;
  return useMemo(() => {
    const rankName = (rank: Rank) => cards(`ranks.${rank}`);
    const suitName = (suit: Suit) => cards(`suits.${suit}`);
    return {
      rankName,
      suitName,
      cardName: (rank, suit) => cards("faceLabel", { rank: rankName(rank), suit: suitName(suit) }),
      faceDown: cards("faceDown"),
      faceLabel: (rank, suit, value) =>
        value === undefined
          ? cards("faceLabel", { rank: rankName(rank), suit: suitName(suit) })
          : cards("cardWithValue", {
              card: cards("faceLabel", { rank: rankName(rank), suit: suitName(suit) }),
              value,
            }),
    };
  }, [cards]);
}
