"use client";

import { useEffect, useState } from "react";
import { CARD_DISCARD_BUMP_MS } from "@/components/card/card-motion";
import type { CardImpact } from "./card-impact";

/**
 * Returns true for the short discard-pile bump (~260 ms) triggered by each
 * correct-burn impact. Watches impact ids so a penalty impact arriving during
 * a bump never cancels it.
 */
export function useDiscardImpactBump(
  impacts: readonly CardImpact[],
): boolean {
  const [seenCorrectId, setSeenCorrectId] = useState(0);
  const [active, setActive] = useState(false);

  let latest = seenCorrectId;
  for (const impact of impacts) {
    if (impact.effect === "correct" && impact.id > latest) {
      latest = impact.id;
    }
  }
  if (latest !== seenCorrectId) {
    setSeenCorrectId(latest);
    setActive(true);
  }

  useEffect(() => {
    if (seenCorrectId === 0) return;
    const timer = setTimeout(
      () => setActive(false),
      CARD_DISCARD_BUMP_MS + 40,
    );
    return () => clearTimeout(timer);
  }, [seenCorrectId]);

  return active;
}
