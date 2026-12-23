"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/format";
import { useLiveText } from "@/i18n/use-live-text";
import {
  DIFFICULTY_PRESETS,
  MAX_CARDS_PER_PLAYER,
  MAX_DECK_COUNT,
  MIN_CARDS_PER_PLAYER,
  MIN_DECK_COUNT,
  PRESET_ORDER,
} from "@/game/difficulty";
import type { SettingsError } from "@/game/difficulty";
import type { DifficultyPreset, GameSettings } from "@/game/types";

interface SettingsPanelProps {
  settings: GameSettings;
  isHost: boolean;
  preset: DifficultyPreset | "custom";
  customCards: number;
  customDecks: number;
  errors: SettingsError[];
  onPreset: (preset: DifficultyPreset) => void;
  onCustom: () => void;
  onCustomCards: (cards: number) => void;
  onCustomDecks: (decks: number) => void;
}

const PRESET_COPY = {
  easy: { label: "choices.easy.label", description: "choices.easy.description" },
  normal: { label: "choices.normal.label", description: "choices.normal.description" },
  tricky: { label: "choices.tricky.label", description: "choices.tricky.description" },
  hard: { label: "choices.hard.label", description: "choices.hard.description" },
  memorizer: { label: "choices.memorizer.label", description: "choices.memorizer.description" },
} as const;

/**
 * Host settings: preset pills on mobile, full rows on desktop. Guests see
 * the same panel read-only — the server refuses their settings anyway.
 */
export function SettingsPanel({
  settings,
  isHost,
  preset,
  customCards,
  customDecks,
  errors,
  onPreset,
  onCustom,
  onCustomCards,
  onCustomDecks,
}: SettingsPanelProps) {
  const t = useTranslations("Lobby.settings");
  const errorsT = useTranslations("Lobby.settings.errors");
  const isCustom = preset === "custom";
  const cards = isCustom ? customCards : settings.cardsPerPlayer;
  const decks = isCustom ? customDecks : settings.deckCount;
  const errorLines = errors.map((issue, index) => ({
    key: `${issue.field}-${issue.code}-${index}`,
    text: errorText(issue),
  }));
  const liveErrors = useLiveText(
    errors.length === 0 ? "settings-error:none" : JSON.stringify(errors),
    errorLines.map((line) => line.text).join(" "),
  );
  const options = [
    ...PRESET_ORDER.map((key) => {
      const definition = DIFFICULTY_PRESETS[key];
      return {
        key,
        label: t(PRESET_COPY[key].label),
        description: t(PRESET_COPY[key].description, {
          cards: definition.cardsPerPlayer,
          decks: definition.deckCount,
        }),
      };
    }),
    {
      key: "custom" as const,
      label: t("choices.custom.label"),
      description: t("choices.custom.description"),
    },
  ];

  function errorText(issue: SettingsError): string {
    if (issue.code === "PILE_TOO_SMALL") {
      return errorsT("pileTooSmall", {
        remaining: issue.remaining,
        playerCount: issue.playerCount,
      });
    }
    if (issue.code === "INVALID_PLAYER_COUNT") {
      return errorsT("playerCount", {
        min: issue.minPlayers,
        max: issue.maxPlayers,
        count: issue.count,
      });
    }
    return issue.field === "cardsPerPlayer"
      ? errorsT("cardsRange", { min: issue.min, max: issue.max })
      : errorsT("deckRange", { min: issue.min, max: issue.max });
  }

  function choose(key: DifficultyPreset | "custom") {
    if (!isHost) return;
    if (key === "custom") {
      onCustom();
    } else {
      onPreset(key);
    }
  }

  return (
    <section className="rounded-panel bg-raised p-4 md:p-6">
      <h2 className="text-h2 text-tile">{t("title")}</h2>
      <p className="mt-3 text-caption text-glaze">
        {t(isHost ? "hostNote" : "guestNote")}
        <span className="hidden md:inline"> {t("everyoneSees")}</span>
      </p>

      <div className="mt-4 flex flex-wrap gap-2 md:hidden">
        {options.map((option) => {
          const selected = preset === option.key;
          return (
            <button
              key={option.key}
              type="button"
              onClick={() => choose(option.key)}
              disabled={!isHost}
              aria-pressed={selected}
              className={cn(
                "h-10 rounded-pill border-[1.5px] px-4 text-label transition-colors motion-reduce:transition-none",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oranje",
                "disabled:cursor-default",
                selected
                  ? "border-transparent bg-tile font-medium text-ink"
                  : "border-glaze/28 text-tile hover:bg-tile/5",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      <div className="mt-3 hidden flex-col gap-[13.5px] md:flex">
        {options.map((option) => {
          const selected = preset === option.key;
          return (
            <button
              key={option.key}
              type="button"
              onClick={() => choose(option.key)}
              disabled={!isHost}
              aria-pressed={selected}
              className={cn(
                "flex h-16 w-full items-center gap-4 rounded-2xl px-4 text-left transition-colors motion-reduce:transition-none",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oranje",
                "disabled:cursor-default",
                selected
                  ? "border-2 border-tile bg-delft"
                  : "border-[1.5px] border-glaze/28 hover:bg-tile/5",
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-label font-medium text-tile">
                  {option.label}
                </span>
                <span className="block text-caption text-glaze">
                  {option.description}
                </span>
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "h-5 w-5 shrink-0 rounded-full",
                  selected ? "bg-tile" : "border-[1.5px] border-glaze/28",
                )}
              />
            </button>
          );
        })}
      </div>

      <StatsGrid
        className="mt-4 md:hidden"
        cards={cards}
        decks={decks}
        editable={isHost && isCustom}
        onCards={onCustomCards}
        onDecks={onCustomDecks}
      />

      {isCustom ? (
        <StatsGrid
          className="mt-4 hidden md:grid"
          cards={cards}
          decks={decks}
          editable={isHost}
          onCards={onCustomCards}
          onDecks={onCustomDecks}
        />
      ) : null}

      {errors.length > 0 ? (
        <div className="mt-3 flex flex-col gap-1">
          {errorLines.map((line) => (
            <p key={line.key} className="text-caption text-danger">
              {line.text}
            </p>
          ))}
        </div>
      ) : null}
      <p className="sr-only" role="alert">
        {liveErrors}
      </p>
    </section>
  );
}

interface StatsGridProps {
  className?: string;
  cards: number;
  decks: number;
  editable: boolean;
  onCards: (cards: number) => void;
  onDecks: (decks: number) => void;
}

function StatsGrid({
  className,
  cards,
  decks,
  editable,
  onCards,
  onDecks,
}: StatsGridProps) {
  const t = useTranslations("Lobby.settings");
  return (
    <div className={cn("grid grid-cols-2 gap-3", className)}>
      <Stat
        label={t("cardsEach")}
        value={cards}
        min={MIN_CARDS_PER_PLAYER}
        max={MAX_CARDS_PER_PLAYER}
        editable={editable}
        onChange={onCards}
      />
      <Stat
        label={t("decks")}
        value={decks}
        min={MIN_DECK_COUNT}
        max={MAX_DECK_COUNT}
        editable={editable}
        onChange={onDecks}
      />
    </div>
  );
}

interface StatProps {
  label: string;
  value: number;
  min: number;
  max: number;
  editable: boolean;
  onChange: (value: number) => void;
}

function Stat({ label, value, min, max, editable, onChange }: StatProps) {
  const t = useTranslations("Lobby.settings");
  return (
    <div>
      <p className="text-caption text-glaze">{label}</p>
      {editable ? (
        <div className="mt-1 flex items-center justify-between gap-1">
          <StepButton
            label={t("decrease", { label: label.toLowerCase() })}
            disabled={value <= min}
            onClick={() => onChange(value - 1)}
          >
            −
          </StepButton>
          <span className="text-h1 text-tile">{value}</span>
          <StepButton
            label={t("increase", { label: label.toLowerCase() })}
            disabled={value >= max}
            onClick={() => onChange(value + 1)}
          >
            +
          </StepButton>
        </div>
      ) : (
        <p className="mt-1 text-h1 text-tile">{value}</p>
      )}
    </div>
  );
}

interface StepButtonProps {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: string;
}

function StepButton({ label, disabled, onClick, children }: StepButtonProps) {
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
