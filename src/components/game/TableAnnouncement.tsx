"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/format";
import { messageId, type UiMessage } from "@/i18n/messages";
import { useLiveText } from "@/i18n/use-live-text";
import { useMessageFormatter } from "@/i18n/use-message";

interface TableAnnouncementProps {
  title: UiMessage;
  detail: UiMessage;
}

/** How long the announcement stays readable before it animates out. */
export const ANNOUNCEMENT_HOLD_MS = 2_200;
/** Exit animation length; the overlay returns null once it has finished. */
export const ANNOUNCEMENT_EXIT_MS = 180;
/** Total overlay lifetime, including the exit animation. */
export const ANNOUNCEMENT_TOTAL_MS = ANNOUNCEMENT_HOLD_MS + ANNOUNCEMENT_EXIT_MS;

/**
 * Full-table announcement layer (game start, peeks, turns, swaps, Dutch Call
 * and game over). A full-width translucent black band keeps the copy readable
 * over any cards. Deliberately non-modal: `pointer-events-none`, no focus
 * trap, and a passive one-shot `pointerdown` listener dismisses it on the
 * first tap without preventing that tap from reaching a card underneath.
 * It auto-dismisses after a 2.2 s hold with a short fade/slide-out.
 */
export function TableAnnouncement({ title, detail }: TableAnnouncementProps) {
  const format = useMessageFormatter();
  const titleText = format(title);
  const detailText = format(detail);
  const liveText = useLiveText(
    `${messageId(title)}|${messageId(detail)}`,
    `${titleText} ${detailText}`,
  );
  const [phase, setPhase] = useState<"in" | "out" | "gone">("in");

  useEffect(() => {
    if (phase !== "in") return;
    const hold = setTimeout(() => setPhase("out"), ANNOUNCEMENT_HOLD_MS);
    const dismiss = () => setPhase("out");
    window.addEventListener("pointerdown", dismiss, { passive: true, once: true });
    window.addEventListener("keydown", dismiss, { once: true });
    return () => {
      clearTimeout(hold);
      window.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("keydown", dismiss);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== "out") return;
    const timer = setTimeout(() => setPhase("gone"), ANNOUNCEMENT_EXIT_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  if (phase === "gone") return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center">
      <p className="sr-only" role="status" aria-live="polite">
        {liveText}
      </p>
      <div
        className={cn(
          "w-full bg-black/60 px-6 py-4 text-center backdrop-blur-[2px] md:py-6",
          phase === "out"
            ? "animate-announcement-out motion-reduce:animate-none"
            : "animate-announcement-in motion-reduce:animate-none",
        )}
      >
        <p className="animate-pop-in text-h1 text-tile motion-reduce:animate-none md:text-display-l">
          {titleText}
        </p>
        <p className="animate-announcement-detail mt-2 text-body font-medium text-tile motion-reduce:animate-none">
          {detailText}
        </p>
      </div>
    </div>
  );
}
