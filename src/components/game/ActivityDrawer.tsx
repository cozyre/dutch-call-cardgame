"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { audioManager } from "@/lib/audio/audioManager";
import { cn } from "@/lib/format";
import { useMessageFormatter } from "@/i18n/use-message";
import type { ToastItem } from "./game-ui";

/** Shared larger-text activity list used by the desktop drawer and the menu. */
export function ActivityList({
  items,
  limit = 30,
  className,
}: {
  items: ToastItem[];
  limit?: number;
  className?: string;
}) {
  const t = useTranslations("Game.activity");
  const format = useMessageFormatter();
  const rows = [...items].reverse().slice(0, limit);
  return (
    <ol className={cn("flex flex-col gap-2", className)}>
      {rows.map((item, index) => (
        <li
          key={item.id}
          className={cn(
            "leading-5",
            index === 0 ? "text-body" : "text-label",
            item.tone === "danger"
              ? "text-danger"
              : item.tone === "success"
                ? "text-success"
                : index === 0
                  ? "text-tile"
                  : "text-glaze",
          )}
        >
          {format(item.message)}
          {item.count > 1 ? ` ×${item.count}` : ""}
        </li>
      ))}
      {rows.length === 0 ? (
        <li className="text-label text-glaze">{t("nothing")}</li>
      ) : null}
    </ol>
  );
}

/**
 * Desktop activity drawer: the larger-text event log (newest line `body`,
 * older rows `label`). Collapsed by default with an unread count; the table
 * stays the focus.
 */
export function ActivityDrawer({ items }: { items: ToastItem[] }) {
  const t = useTranslations("Game.activity");
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(0);
  const unread = Math.max(0, items.length - seen);

  return (
    <div className="fixed bottom-4 right-4 z-30 hidden lg:block">
      {open ? (
        <section
          aria-label={t("logAria")}
          className="mb-2 w-[360px] rounded-panel border border-glaze/20 bg-raised p-4 shadow-lg shadow-ink/60"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-h2 text-tile">{t("title")}</h2>
            <button
              type="button"
              aria-label={t("close")}
              onClick={() => {
                audioManager.playSfx("buttonClick");
                setSeen(items.length);
                setOpen(false);
              }}
              className="inline-flex h-11 w-11 items-center justify-center rounded-pill text-glaze transition-colors motion-reduce:transition-none hover:bg-tile/5 hover:text-tile focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oranje"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
              >
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <ActivityList
            items={items}
            className="mt-2 max-h-[min(420px,50dvh)] overflow-y-auto pr-1"
          />
        </section>
      ) : null}
      <div className="flex justify-end">
        <button
          type="button"
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => {
            audioManager.playSfx("buttonClick");
            setSeen(items.length);
            setOpen((value) => !value);
          }}
          className="inline-flex h-12 items-center gap-2 rounded-pill border border-glaze/20 bg-raised px-4 text-label font-semibold text-tile shadow-lg shadow-ink/60 transition-colors motion-reduce:transition-none hover:bg-tile/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oranje"
        >
          {t("title")}
          {!open && unread > 0 ? (
            <span className="inline-flex min-w-5 items-center justify-center rounded-pill bg-oranje px-1.5 text-caption font-bold text-ink">
              {unread}
            </span>
          ) : null}
        </button>
      </div>
    </div>
  );
}
