"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { LOCAL_SELF_NAME, UNKNOWN_NAME } from "./messages";

/**
 * Resolves raw display names at render time. The two private-use sentinels
 * never reach the screen; every other name is shown exactly as stored.
 */
export function useDisplayName(): (name: string) => string {
  const t = useTranslations("Common");
  return useCallback(
    (name: string) =>
      name === LOCAL_SELF_NAME
        ? t("you")
        : name === UNKNOWN_NAME
          ? t("someone")
          : name,
    [t],
  );
}
