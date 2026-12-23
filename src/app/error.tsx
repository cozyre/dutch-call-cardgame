"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";

/** Route-level error boundary — inside the root layout, so intl works. */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("Pages.error");

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[482px] flex-col justify-center px-6 py-10">
      <p className="text-label font-semibold tracking-[2px] text-oranje">
        {t("eyebrow")}
      </p>
      <h1 className="mt-2 text-h1 text-tile md:text-display-l">
        {t("title")}
      </h1>
      <p className="mt-3 text-body text-glaze">{t("body")}</p>
      <div className="mt-6 flex flex-col gap-3">
        <Button variant="primary" fullWidth onClick={reset}>
          {t("retry")}
        </Button>
        <Link
          href="/"
          className="inline-flex h-[52px] w-full items-center justify-center rounded-pill border-[1.5px] border-tile px-6 text-body font-medium text-tile transition-[filter,background-color,opacity] duration-150 motion-reduce:transition-none hover:bg-tile/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oranje"
        >
          {t("home")}
        </Link>
      </div>
    </main>
  );
}
