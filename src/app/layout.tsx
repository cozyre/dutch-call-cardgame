import type { Metadata } from "next";
import { Bricolage_Grotesque, Fraunces, Noto_Sans_SC } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { AudioProvider } from "@/components/audio/AudioProvider";
import { htmlLang, type AppLocale } from "@/i18n/config";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  axes: ["opsz"],
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
});

// CJK fallback only: preload is off and the font sits after Bricolage, so
// English and Indonesian sessions never request these slices.
const notoSansSc = Noto_Sans_SC({
  variable: "--font-noto-sans-sc",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  preload: false,
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Meta");
  return {
    title: t("title"),
    description: t("description"),
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = (await getLocale()) as AppLocale;
  const messages = await getMessages();

  return (
    <html
      lang={htmlLang(locale)}
      className={`${bricolage.variable} ${fraunces.variable} ${notoSansSc.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-ink text-tile">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <AudioProvider>{children}</AudioProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
