"use client";

import { useCallback } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { LOCAL_SELF_NAME, UNKNOWN_NAME, type UiMessage } from "./messages";

type LooseTranslator = (
  key: string,
  values?: Record<string, unknown>,
) => string;

/**
 * Formats a typed descriptor at render time. Rank and suit values stay raw
 * in the descriptor and are localized here, so a language switch re-renders
 * the same descriptor correctly. Lists use Intl's locale-aware conjunction.
 */
export function useMessageFormatter(): (message: UiMessage) => string {
  const t = useTranslations() as unknown as LooseTranslator;
  const cards = useTranslations("Cards") as unknown as LooseTranslator;
  const format = useFormatter();

  return useCallback(
    (message: UiMessage) => {
      const values: Record<string, unknown> = {};
      if (message.values !== undefined) {
        for (const [name, raw] of Object.entries(message.values)) {
          if (name === "rank" && typeof raw === "string") {
            values[name] = cards(`ranks.${raw}`);
          } else if (name === "suit" && typeof raw === "string") {
            values[name] = cards(`suits.${raw}`);
          } else if (name === "names" && Array.isArray(raw)) {
            values[name] = format.list(
              raw.map((entry) =>
                entry === LOCAL_SELF_NAME
                  ? t("Common.you")
                  : entry === UNKNOWN_NAME
                    ? t("Common.someone")
                    : String(entry),
              ),
              { type: "conjunction" },
            );
          } else if (raw === LOCAL_SELF_NAME) {
            values[name] = t("Common.you");
          } else if (raw === UNKNOWN_NAME) {
            values[name] = t("Common.someone");
          } else {
            values[name] = raw;
          }
        }
      }
      return t(message.key, values);
    },
    [cards, format, t],
  );
}
