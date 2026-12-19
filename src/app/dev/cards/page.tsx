import type { Metadata } from "next";
import { CardPlayground } from "@/components/dev/CardPlayground";

export const metadata: Metadata = {
  title: "Card motion lab · Dutch Call",
  description: "Development-only playground for the table's card animations.",
  robots: { index: false, follow: false },
};

/**
 * /dev/cards (Phase 8). A mock table with one button per card animation so
 * each step can be checked on mobile and desktop without a room. Kept
 * available in production builds for device testing on preview deploys; it
 * carries no game state and is not linked from the app.
 */
export default function DevCardsPage() {
  return <CardPlayground />;
}
