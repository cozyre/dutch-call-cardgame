import { useTranslations } from "next-intl";
import { StepperButton } from "./StepperButton";

interface PracticePanelProps {
  botCount: number;
  minBots: number;
  maxBots: number;
  onBotCount: (count: number) => void;
}

/**
 * The practice lobby's room panel: where a network lobby shows the room code
 * and invite actions, practice shows what this table is — no code to share,
 * because the bots live in this tab only (plan §13). The host can add or
 * remove bots here; the count must stay inside the 3–6 seat restriction and
 * the current settings' center-pile budget.
 */
export function PracticePanel({
  botCount,
  minBots,
  maxBots,
  onBotCount,
}: PracticePanelProps) {
  const t = useTranslations("Lobby.practice");
  return (
    <section className="rounded-panel bg-raised p-4 md:p-6">
      <p className="text-h2 text-tile">{t("title")}</p>
      <p className="mt-1 text-label text-glaze">
        {t("note", { count: botCount })}
      </p>
      <div className="mt-4 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-label font-medium text-tile">{t("bots")}</p>
          <p className="text-caption text-glaze">
            {maxBots > minBots
              ? t("range", { min: minBots, max: maxBots })
              : t("mostAllowed", { count: botCount })}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <StepperButton
            label={t("remove")}
            disabled={botCount <= minBots}
            onClick={() => onBotCount(botCount - 1)}
          >
            −
          </StepperButton>
          <span className="min-w-6 text-center text-h1 text-tile">
            {botCount}
          </span>
          <StepperButton
            label={t("add")}
            disabled={botCount >= maxBots}
            onClick={() => onBotCount(botCount + 1)}
          >
            +
          </StepperButton>
        </div>
      </div>
    </section>
  );
}
