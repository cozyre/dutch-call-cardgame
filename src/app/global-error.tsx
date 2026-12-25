"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/Button";
import "./globals.css";

type GlobalLocale = "en" | "id" | "zh";

/**
 * A tiny self-contained string table: global-error replaces the root layout,
 * so the next-intl provider (and its catalogs) are not available here.
 */
const COPY: Record<GlobalLocale, { lang: string; title: string; body: string; reload: string }> = {
  en: {
    lang: "en",
    title: "Something went wrong",
    body: "Reload the page to try again.",
    reload: "Reload",
  },
  id: {
    lang: "id",
    title: "Terjadi kesalahan",
    body: "Muat ulang halaman untuk mencoba lagi.",
    reload: "Muat ulang",
  },
  zh: {
    lang: "zh-Hans",
    title: "出了点问题",
    body: "重新加载页面以重试。",
    reload: "重新加载",
  },
};

function cookieLocale(): GlobalLocale {
  if (typeof document === "undefined") return "en";
  const match = document.cookie.match(/(?:^|;\s*)locale=([^;]+)/);
  const value = match ? decodeURIComponent(match[1]!) : "";
  return value === "id" || value === "zh" ? value : "en";
}

const noopSubscribe = () => () => {};

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const locale = useSyncExternalStore(
    noopSubscribe,
    cookieLocale,
    (): GlobalLocale => "en",
  );
  useEffect(() => {
    console.error(error);
  }, [error]);

  const copy = COPY[locale];
  return (
    <html lang={copy.lang} className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-ink text-tile">
        <main className="mx-auto flex min-h-dvh w-full max-w-[482px] flex-col justify-center px-6 py-10">
          <h1 className="text-h1 text-tile md:text-display-l">{copy.title}</h1>
          <p className="mt-3 text-body text-glaze">{copy.body}</p>
          <div className="mt-6">
            <Button
              variant="primary"
              fullWidth
              onClick={() => {
                if (reset) reset();
                window.location.reload();
              }}
            >
              {copy.reload}
            </Button>
          </div>
        </main>
      </body>
    </html>
  );
}
