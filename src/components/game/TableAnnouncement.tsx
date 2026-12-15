"use client";

import { useEffect, useState } from "react";

interface TableAnnouncementProps {
  title: string;
  detail: string;
}

const ANNOUNCEMENT_MS = 2_200;

/**
 * Full-table announcement layer (peek and queen-swap phases). A full-width
 * translucent black band keeps the copy readable over any cards. Deliberately
 * non-modal: `pointer-events-none`, no focus trap, and a passive one-shot
 * `pointerdown` listener dismisses it on the first tap without preventing that
 * tap from reaching a card underneath. It auto-dismisses after 2.2 s.
 */
export function TableAnnouncement({ title, detail }: TableAnnouncementProps) {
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
      className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center"
    >
      <div className="w-full animate-card-enter bg-black/60 px-6 py-4 text-center backdrop-blur-[2px] md:py-6">
        <p className="animate-card-zoom text-h1 text-tile md:text-display-l">
          {title}
        </p>
        <p className="mt-2 text-body font-medium text-tile">{detail}</p>
      </div>
    </div>
  );
}
