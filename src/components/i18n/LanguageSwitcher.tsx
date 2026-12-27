"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type KeyboardEvent,
} from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  LOCALE_LABELS,
  LOCALE_SHORT_LABELS,
  LOCALES,
  isLocale,
  localeCookie,
  type AppLocale,
} from "@/i18n/config";
import { audioManager } from "@/lib/audio/audioManager";
import { cn } from "@/lib/format";

interface LanguageSwitcherProps {
  /** `compact` for headers, `row` for the in-game menu. */
  variant?: "compact" | "row";
  className?: string;
}

/** Writes the year-long locale cookie and refreshes the server-rendered copy. */
export function LanguageSwitcher({
  variant = "compact",
  className,
}: LanguageSwitcherProps) {
  const router = useRouter();
  const saved = useLocale();
  const t = useTranslations("Common");
  const current: AppLocale = isLocale(saved) ? saved : "en";
  const [tracked, setTracked] = useState<AppLocale>(current);
  const [value, setValue] = useState<AppLocale>(current);
  const [open, setOpen] = useState(false);
  const [, startTransition] = useTransition();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  if (tracked !== current) {
    setTracked(current);
    setValue(current);
  }

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        rootRef.current &&
        event.target instanceof Node &&
        !rootRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const index = Math.max(0, LOCALES.indexOf(value));
    optionRefs.current[index]?.focus();
  }, [open, value]);

  function change(next: AppLocale) {
    if (next === value) return;
    setValue(next);
    writeLocaleCookie(next);
    startTransition(() => router.refresh());
  }

  function choose(next: AppLocale) {
    audioManager.playSfx("buttonClick");
    setOpen(false);
    change(next);
    triggerRef.current?.focus();
  }

  function closeAndFocusTrigger() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
    }
  }

  function handleOptionKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    const last = LOCALES.length - 1;
    let next: number | null = null;
    if (event.key === "ArrowDown") next = index === last ? 0 : index + 1;
    else if (event.key === "ArrowUp") next = index === 0 ? last : index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    else if (event.key === "Escape") {
      event.preventDefault();
      closeAndFocusTrigger();
      return;
    } else if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    if (next !== null) {
      event.preventDefault();
      optionRefs.current[next]?.focus();
    }
  }

  const label =
    variant === "row" ? LOCALE_LABELS[value] : LOCALE_SHORT_LABELS[value];

  const control = (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label={t("language")}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => {
          audioManager.playSfx("buttonClick");
          setOpen((wasOpen) => !wasOpen);
        }}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          "inline-flex h-12 items-center justify-between gap-2 rounded-pill border border-glaze/30 bg-raised pl-3 pr-2.5",
          "text-label font-medium text-tile transition-colors duration-150 motion-reduce:transition-none hover:bg-tile/5",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oranje",
          variant === "row" ? "w-[190px]" : "min-w-[76px]",
        )}
      >
        <GlobeIcon className="h-4 w-4 shrink-0 text-glaze" />
        <span className="min-w-0 flex-1 truncate text-left">{label}</span>
        <ChevronIcon
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-glaze transition-transform duration-150 motion-reduce:transition-none",
            open && "rotate-180",
          )}
        />
      </button>

      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={t("language")}
          className="absolute right-0 top-full z-50 mt-2 w-[190px] rounded-panel border border-glaze/20 bg-raised p-1.5 shadow-lg shadow-ink/60"
        >
          {LOCALES.map((locale, index) => {
            const selected = locale === value;
            return (
              <li key={locale} role="none">
                <button
                  ref={(node) => {
                    optionRefs.current[index] = node;
                  }}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  tabIndex={-1}
                  onClick={() => choose(locale)}
                  onKeyDown={(event) => handleOptionKeyDown(event, index)}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-input px-3 py-2 text-left text-label font-medium",
                    "transition-colors duration-150 motion-reduce:transition-none",
                    "focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-oranje",
                    selected
                      ? "bg-tile/10 text-tile"
                      : "text-glaze hover:bg-tile/5 hover:text-tile focus:bg-tile/5 focus:text-tile",
                  )}
                >
                  <span className="truncate">
                    {variant === "row"
                      ? LOCALE_LABELS[locale]
                      : LOCALE_SHORT_LABELS[locale]}
                  </span>
                  {selected ? <CheckIcon className="h-4 w-4 shrink-0 text-tile" /> : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );

  if (variant === "row") {
    return (
      <div className={cn("flex items-center justify-between gap-4", className)}>
        <span className="text-label font-semibold text-tile">
          {t("language")}
        </span>
        {control}
      </div>
    );
  }

  return <div className={cn("inline-flex", className)}>{control}</div>;
}

function writeLocaleCookie(locale: AppLocale) {
  const secure = window.location.protocol === "https:";
  document.cookie = localeCookie(locale, secure);
}

function GlobeIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.4 3.8 5.4 3.8 9s-1.3 6.6-3.8 9c-2.5-2.4-3.8-5.4-3.8-9S9.5 5.4 12 3Z" />
    </svg>
  );
}

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}
