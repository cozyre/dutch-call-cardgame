"use client";

import { useEffect } from "react";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { audioManager } from "@/lib/audio/audioManager";
import { cn } from "@/lib/format";
import { messageId } from "@/i18n/messages";
import { useLiveText } from "@/i18n/use-live-text";
import { useMessageFormatter } from "@/i18n/use-message";
import type { ToastItem } from "./game-ui";

const TOAST_MS = 3_500;

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
  /** Persistent danger toast (connection loss) shown until reconnected. */
  connection?: ReactNode;
}

function ToastRow({
  toast,
  onDismiss,
}: {
  toast: ToastItem;
  onDismiss: (id: number) => void;
}) {
  const format = useMessageFormatter();
  const t = useTranslations("Common.actions");
  const text = format(toast.message);
  const liveText = useLiveText(messageId(toast.message), text);

  useEffect(() => {
    const timeout = setTimeout(() => onDismiss(toast.id), TOAST_MS);
    return () => clearTimeout(timeout);
  }, [toast.id, onDismiss]);

  return (
    <div className="pointer-events-auto max-w-[min(360px,calc(100vw-24px))]">
      <button
        type="button"
        onClick={() => {
          audioManager.playSfx("buttonClick");
          onDismiss(toast.id);
        }}
        aria-label={t("dismissNotification", { message: text })}
        className={cn(
          "flex min-h-11 w-full items-center gap-2 rounded-panel border bg-raised px-4 py-2.5 text-left text-label text-tile shadow-lg shadow-ink/60",
          "transition-colors motion-reduce:transition-none hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oranje",
          toast.tone === "success" && "border-success/60 text-success",
          toast.tone === "danger" && "border-danger text-danger",
          toast.tone === "neutral" && "border-glaze/20",
        )}
      >
        <span className="min-w-0 flex-1">{text}</span>
        {toast.count > 1 ? (
          <span aria-hidden="true" className="shrink-0 text-caption text-glaze">
            ×{toast.count}
          </span>
        ) : null}
      </button>
      <span className="sr-only" aria-live="polite">
        {liveText}
      </span>
    </div>
  );
}

/**
 * The toast stack: at most two rows, 3.5 s auto-dismiss, tap to dismiss. The
 * container is fixed just under the header and `pointer-events-none` except
 * for the toast buttons, so it never covers the hand or the match strip as a
 * blocking panel. The persistent connection toast uses the same stack.
 */
export function ToastStack({ toasts, onDismiss, connection }: ToastStackProps) {
  if (toasts.length === 0 && !connection) return null;
  const visible = toasts.slice(-2);
  return (
    <div className="pointer-events-none fixed inset-x-3 top-14 z-[60] flex flex-col items-center gap-2 md:inset-x-auto md:right-4 md:top-16 md:items-end">
      {connection ? (
        <div className="pointer-events-auto max-w-[min(360px,calc(100vw-24px))]">
          {connection}
        </div>
      ) : null}
      {visible.map((toast) => (
        <ToastRow key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
