"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { messageId, type UiMessage } from "@/i18n/messages";
import { useLiveText } from "@/i18n/use-live-text";
import { useMessageFormatter } from "@/i18n/use-message";

interface LobbyFooterProps {
  isHost: boolean;
  canStart: boolean;
  playerCount: number;
  minPlayers: number;
  error: UiMessage | null;
  onStart: () => void;
}

/** Start control and the one-line status under the settings. */
export function LobbyFooter({
  isHost,
  canStart,
  playerCount,
  minPlayers,
  error,
  onStart,
}: LobbyFooterProps) {
  const t = useTranslations("Lobby.footer");
  const format = useMessageFormatter();
  const errorText = error ? format(error) : "";
  const liveError = useLiveText(
    error ? messageId(error) : "lobby-error:none",
    errorText,
  );
  const missing = Math.max(0, minPlayers - playerCount);
  const status = canStart
    ? isHost
      ? t("readyHost", { count: playerCount })
      : t("readyGuest", { count: playerCount })
    : t("waiting", { missing });

  return (
    <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
      {isHost ? (
        <Button
          variant="primary"
          fullWidth
          onClick={onStart}
          disabled={!canStart}
          className="md:order-2 md:w-[142px]"
        >
          {t("start")}
        </Button>
      ) : null}
      <div className="flex flex-col gap-1 md:order-1">
        <p className="text-center text-label text-glaze md:text-left md:text-body">
          {status}
        </p>
        {error ? (
          <p className="text-center text-caption text-danger md:text-left">
            {errorText}
          </p>
        ) : null}
        <p className="sr-only" role="alert">
          {liveError}
        </p>
      </div>
    </div>
  );
}
