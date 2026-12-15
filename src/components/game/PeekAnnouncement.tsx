"use client";

import { useEffect, useState } from "react";

interface PeekAnnouncementProps {
  title: string;
  detail: string;
}

const ANNOUNCEMENT_MS = 2_200;

/**
 * Full-table "Everyone can peek!" text layer. Deliberately non-modal:
 * `pointer-events-none`, no scrim and no focus trap. It auto-dismisses after
 * 2.2 s, and a passive one-shot `pointerdown` listener dismisses it on the
 * first tap without preventing that tap from reaching a card underneath.
 */
export function PeekAnnouncement({ title, detail }: PeekAnnouncementProps) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (!visible) return;
    const timeout = setTimeout(() => setVisible(false), ANNOUNCEMENT_MS);
    const dismiss = () => setVisible(false);
    window.addEventListener("pointerdown", dismiss, { passive: true, once: true });
    window.addEventListener("keydown", dismiss, { once: true });
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("keydown", dismiss);
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-40 flex flex-col items-center justify-center px-6 text-center"
    >
      <p className="animate-card-zoom text-h1 text-tile drop-shadow-[0_2px_12px_rgba(14,27,69,0.9)] md:text-display-l">
        {title}
      </p>
      <p className="mt-2 text-body font-medium text-tile drop-shadow-[0_1px_8px_rgba(14,27,69,0.9)]">
        {detail}
      </p>
    </div>
  );
}
