"use client";

import { messageId } from "@/i18n/messages";
import { useLiveText } from "@/i18n/use-live-text";
import { useMessageFormatter } from "@/i18n/use-message";
import { formatClock, RECONNECT_GRACE_MS } from "./game-ui";

interface ConnectionBannerProps {
  /** The tab's own socket status. */
  status: "connecting" | "connected" | "disconnected";
  /** When this player's own seat was marked disconnected (server clock). */
  disconnectedAt: number | null;
  now: number;
}

/**
 * Reconnect feedback as a persistent danger toast in the toast stack. The
 * seat survives a 60 s grace window, then the server forfeits it — the
 * countdown here is display-only.
 */
export function ConnectionBanner({
  status,
  disconnectedAt,
  now,
}: ConnectionBannerProps) {
  const format = useMessageFormatter();

  const graceLeft =
    disconnectedAt !== null
      ? Math.max(0, RECONNECT_GRACE_MS - Math.max(0, now - disconnectedAt))
      : null;
  const clock = graceLeft !== null ? formatClock(graceLeft) : null;
  const titleMessage =
    status === "connected"
      ? ({ key: "Game.connection.lost" } as const)
      : ({ key: "Game.connection.reconnecting" } as const);
  const detailMessage = clock
    ? ({
        key: "Game.connection.seatWaits",
        values: { time: clock },
      } as const)
    : ({ key: "Game.connection.trying" } as const);
  const title = format(titleMessage);
  const detail = format(detailMessage);
  const liveText = useLiveText(
    `${messageId(titleMessage)}|${messageId(detailMessage)}`,
    `${title} ${detail}`,
  );
  if (status === "connected" && disconnectedAt === null) return null;

  return (
    <div className="rounded-panel border border-danger bg-raised px-4 py-2.5 text-left shadow-lg shadow-ink/60">
      <p className="sr-only" role="status" aria-live="assertive">
        {liveText}
      </p>
      <p className="text-label font-semibold text-danger">{title}</p>
      <p className="mt-0.5 text-caption text-glaze">{detail}</p>
    </div>
  );
}
