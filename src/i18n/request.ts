import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  isLocale,
  type AppLocale,
} from "./config";
import en from "../../messages/en.json";
import id from "../../messages/id.json";
import zh from "../../messages/zh.json";

const MESSAGES: Record<AppLocale, typeof en> = { en, id, zh };

export default getRequestConfig(async () => {
  const saved = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(saved) ? saved : DEFAULT_LOCALE;
  return { locale, messages: MESSAGES[locale] };
});
