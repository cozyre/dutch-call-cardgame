import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CardPlayground } from "@/components/dev/CardPlayground";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Dev.cards");
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    robots: { index: false, follow: false },
  };
}

/**
 * /dev/cards (Phase 8). A mock table with one button per card animation so
 * each step can be checked on mobile and desktop without a room. Kept
 * available in production builds for device testing on preview deploys; it
 * carries no game state and is not linked from the app.
 */
export default function DevCardsPage() {
  return <CardPlayground />;
}
