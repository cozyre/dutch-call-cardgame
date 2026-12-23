"use client";

import { useTranslations } from "next-intl";
import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/lib/format";
import { useDisplayName } from "@/i18n/use-display-name";
import type { LobbyPlayerView } from "@/server/protocol";

interface PlayerListProps {
  players: LobbyPlayerView[];
  youId: string | null;
  maxPlayers: number;
  /** Practice tables are filled by bots — no empty network seats to show. */
  practice?: boolean;
}

/**
 * The lobby roster. Empty seats fill up to the six-player maximum; the
 * viewer's own row gets the orange avatar and an extra beat of space on
 * mobile, exactly as in the design. A practice table never shows waiting
 * seats: its roster is you plus the chosen bots.
 */
export function PlayerList({
  players,
  youId,
  maxPlayers,
  practice = false,
}: PlayerListProps) {
  const t = useTranslations("Lobby.players");
  const displayName = useDisplayName();
  const missing = practice ? 0 : Math.max(0, maxPlayers - players.length);

  return (
    <section className="rounded-panel bg-raised p-4 md:p-6">
      <h2 className="text-h2 text-tile">
        {t("title", { count: players.length, max: maxPlayers })}
      </h2>
      <ul className="mt-10 flex flex-col gap-3 md:mt-3">
        {players.map((player) => {
          const isYou = player.id === youId;
          const labels = [
            player.isHost ? t("host") : null,
            isYou ? t("you") : null,
          ].filter(Boolean);
          return (
            <li
              key={player.id}
              className={cn(
                "flex items-center gap-3",
                isYou && "mb-[30px] md:mb-0",
              )}
            >
              <Avatar
                name={displayName(player.name)}
                size={40}
                tone={isYou ? "oranje" : "delft"}
                offline={!player.connected}
              />
              <p className="min-w-0 flex-1 truncate text-label font-medium text-tile">
                {displayName(player.name)}
              </p>
              <p className="shrink-0 text-caption text-glaze">
                {!player.connected
                  ? t("reconnecting")
                  : labels.length > 0
                    ? labels.join(" · ")
                    : null}
              </p>
            </li>
          );
        })}
        {Array.from({ length: missing }).map((_, index) => (
          <li key={`empty-${index}`} className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="h-10 w-10 shrink-0 rounded-full border-[1.5px] border-dashed border-glaze/28"
            />
            <p className="text-label text-glaze">{t("waiting")}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
