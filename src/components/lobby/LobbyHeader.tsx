"use client";

import { useTranslations } from "next-intl";
import { AudioControls } from "@/components/audio/AudioControls";
import { HowToPlayButton } from "@/components/help/HowToPlayButton";
import { LanguageSwitcher } from "@/components/i18n/LanguageSwitcher";
import { Button } from "@/components/ui/Button";

interface LobbyHeaderProps {
  onLeave: () => void;
}

/** The lobby header: title, lobby bounds, help and exit. */
export function LobbyHeader({ onLeave }: LobbyHeaderProps) {
  const t = useTranslations("Lobby.header");
  return (
    <header className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
      <div className="min-w-0">
        <h1 className="text-h1 text-tile md:text-display-l">{t("title")}</h1>
        <p className="mt-1 max-w-[342px] text-body text-glaze md:max-w-none">
          {t("subtitle")}
        </p>
      </div>
      <div className="flex max-w-full shrink-0 flex-wrap items-center justify-end gap-2 self-end md:mt-[10px] md:self-auto">
        <LanguageSwitcher />
        <AudioControls />
        <HowToPlayButton />
        <Button variant="accent" onClick={onLeave}>
          {t("leave")}
        </Button>
      </div>
    </header>
  );
}
