"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";

interface RoomCodePanelProps {
  code: string;
  copied: "code" | "link" | null;
  onCopy: (kind: "code" | "link") => void;
}

/** Room code plus the share actions: one button on mobile, two on desktop. */
export function RoomCodePanel({ code, copied, onCopy }: RoomCodePanelProps) {
  const t = useTranslations("Lobby.roomCode");
  return (
    <section className="rounded-panel bg-raised p-4 md:p-6">
      <p className="text-label text-glaze">{t("label")}</p>
      <p className="mt-2 text-code-room text-tile md:mt-3">{code}</p>

      <div className="mt-0 flex gap-3 md:mt-1">
        <Button
          variant="secondary"
          fullWidth
          onClick={() => onCopy("link")}
          className="md:hidden"
        >
          {copied === "link" ? t("copied") : t("copyInvite")}
        </Button>
        <Button
          variant="secondary"
          onClick={() => onCopy("code")}
          className="max-md:hidden md:flex-1"
        >
          {copied === "code" ? t("copied") : t("copyCode")}
        </Button>
        <Button
          variant="secondary"
          onClick={() => onCopy("link")}
          className="max-md:hidden md:flex-1"
        >
          {copied === "link" ? t("copied") : t("copyInvite")}
        </Button>
      </div>
    </section>
  );
}
