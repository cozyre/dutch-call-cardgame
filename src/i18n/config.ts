export const LOCALES = ["en", "id", "zh"] as const;

export type AppLocale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: AppLocale = "en";

export const LOCALE_COOKIE = "locale";

/** One year, in seconds. */
export const LOCALE_COOKIE_MAX_AGE = 31_536_000;

/** Cookie header written when the user picks a language. */
export function localeCookie(locale: AppLocale, secure = false): string {
  return `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${LOCALE_COOKIE_MAX_AGE}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

/** The language choice is always shown in its own language. */
export const LOCALE_LABELS: Record<AppLocale, string> = {
  en: "English",
  id: "Bahasa Indonesia",
  zh: "简体中文",
};

/** Short labels for the compact header control. */
export const LOCALE_SHORT_LABELS: Record<AppLocale, string> = {
  en: "EN",
  id: "ID",
  zh: "中文",
};

export function isLocale(value: unknown): value is AppLocale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** The HTML `lang` value for a stored app locale. */
export function htmlLang(locale: AppLocale): string {
  return locale === "zh" ? "zh-Hans" : locale;
}
