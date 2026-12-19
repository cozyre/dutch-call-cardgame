import { cn } from "@/lib/format";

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
  const range =
    minBots === maxBots ? `${minBots}` : `${minBots}–${maxBots}`;

  return (
    <section className="rounded-panel bg-raised p-4 md:p-6">
      <p className="text-h2 text-tile">Practice table</p>
      <p className="mt-1 text-label text-glaze">
        You plus {botCount} bots — no invite code needed.
      </p>
      <div className="mt-4 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-label font-medium text-tile">Bots</p>
          <p className="text-caption text-glaze">
            {maxBots > minBots
              ? `${range} opponents, depending on the settings.`
              : `${botCount} is the most these settings allow.`}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <BotStepButton
            label="Remove a bot"
            disabled={botCount <= minBots}
            onClick={() => onBotCount(botCount - 1)}
          >
            −
          </BotStepButton>
          <span className="min-w-6 text-center text-h1 text-tile">
            {botCount}
          </span>
          <BotStepButton
            label="Add a bot"
            disabled={botCount >= maxBots}
            onClick={() => onBotCount(botCount + 1)}
          >
            +
          </BotStepButton>
        </div>
      </div>
    </section>
  );
}

interface BotStepButtonProps {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: string;
}

function BotStepButton({
  label,
  disabled,
  onClick,
  children,
}: BotStepButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex h-12 w-12 items-center justify-center rounded-pill border-[1.5px] border-glaze/28 text-body text-tile",
        "transition-colors motion-reduce:transition-none hover:bg-tile/5",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oranje",
        "disabled:pointer-events-none disabled:opacity-30",
      )}
    >
      {children}
    </button>
  );
}
