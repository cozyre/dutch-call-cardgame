"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { AudioSettingsSection } from "@/components/audio/AudioControls";
import { LanguageSwitcher } from "@/components/i18n/LanguageSwitcher";
import { audioManager } from "@/lib/audio/audioManager";
import { useLiveText } from "@/i18n/use-live-text";
import type { ToastItem } from "./game-ui";
import { ActivityList } from "./ActivityDrawer";
import { ChipButton } from "./ChipButton";

interface GameMenuProps {
  code: string;
  practice: boolean;
  settingsLabel: string | null;
  feed: ToastItem[];
  onLeave: () => void;
}

/**
 * The single secondary-information surface for the table header. It holds
 * the room code + invite copy (or the practice label), the settings line,
 * the language row, the activity log, and Leave room behind an inline
 * confirm. (How to play lives in the header, next to the menu on desktop and
 * at the right edge on mobile.) A native <dialog> provides focus trapping,
 * Escape and backdrop semantics.
 */
export function GameMenu({
  code,
  practice,
  settingsLabel,
  feed,
  onLeave,
}: GameMenuProps) {
  const t = useTranslations("Game.menu");
  const activityT = useTranslations("Game.activity");
  const [open, setOpen] = useState(false);
  const [confirmingLeave, setConfirmingLeave] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [failedUrl, setFailedUrl] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedText = t("inviteCopied");
  const failedText = failedUrl ? t("copyLink", { url: failedUrl }) : "";
  const liveCopy = useLiveText(
    copyState === "idle" ? "idle" : `${copyState}|${failedUrl}`,
    copyState === "copied" ? copiedText : copyState === "failed" ? failedText : "",
  );

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    closeRef.current?.focus();
  }, [open]);

  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    [],
  );

  function openMenu() {
    audioManager.playSfx("buttonClick");
    setConfirmingLeave(false);
    setCopyState("idle");
    setFailedUrl("");
    setOpen(true);
  }

  function closeMenu() {
    audioManager.playSfx("buttonClick");
    setOpen(false);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  }

  async function copyInvite() {
    const url = `${window.location.origin}/room/${code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopyState("copied");
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopyState("idle"), 2_000);
    } catch {
      setCopyState("failed");
      setFailedUrl(url);
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={t("open")}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={openMenu}
        className="inline-flex h-12 w-12 items-center justify-center rounded-pill border border-glaze/30 bg-raised text-tile transition-colors motion-reduce:transition-none hover:bg-tile/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oranje"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
        >
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>

      {open ? (
        <dialog
          ref={dialogRef}
          aria-labelledby="game-menu-title"
          onClose={closeMenu}
          onClick={(event) => {
            if (event.target === event.currentTarget) closeMenu();
          }}
          className="help-dialog m-auto w-[calc(100vw-1.5rem)] max-w-[420px] rounded-panel border-0 bg-transparent p-0 text-tile outline-none"
        >
          <div className="flex max-h-[min(84dvh,680px)] flex-col overflow-hidden rounded-panel bg-raised">
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-glaze/20 px-5 py-3">
              <h2 id="game-menu-title" className="text-h2 text-tile">
                {t("title")}
              </h2>
              <button
                ref={closeRef}
                type="button"
                aria-label={t("close")}
                onClick={closeMenu}
                className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-pill text-glaze transition-colors motion-reduce:transition-none hover:bg-tile/5 hover:text-tile focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oranje"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                >
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <section aria-label={t("roomInfo")}>
                <p className="text-caption text-glaze">
                  {practice ? t("practiceTable") : t("room")}
                </p>
                {practice ? (
                  <p className="mt-1 text-h2 text-tile">{t("playWithBots")}</p>
                ) : (
                  <div className="mt-1 flex items-center gap-3">
                    <p className="text-h2 font-semibold tracking-[2px] text-tile">
                      {code}
                    </p>
                    <ChipButton variant="secondary" onClick={copyInvite}>
                      {copyState === "copied" ? copiedText : t("copyInvite")}
                    </ChipButton>
                  </div>
                )}
                <span className="sr-only" aria-live="polite">
                  {liveCopy}
                </span>
                {settingsLabel ? (
                  <p className="mt-1 text-label text-glaze">{settingsLabel}</p>
                ) : null}
                {copyState === "failed" && failedUrl ? (
                  <p className="mt-2 break-all rounded-input bg-ink/40 px-3 py-2 text-caption text-glaze">
                    {failedText}
                  </p>
                ) : null}
              </section>

              <div className="my-4 h-px bg-glaze/20" />

              <LanguageSwitcher variant="row" />

              <div className="my-4 h-px bg-glaze/20" />

              <AudioSettingsSection />

              <div className="my-4 h-px bg-glaze/20" />

              <section aria-label={activityT("logAria")}>
                <h3 className="text-label font-semibold text-tile">
                  {activityT("title")}
                </h3>
                <ActivityList
                  items={feed}
                  limit={20}
                  className="mt-2 max-h-44 overflow-y-auto pr-1"
                />
              </section>

              <div className="my-4 h-px bg-glaze/20" />

              {confirmingLeave ? (
                <div className="rounded-panel border border-oranje/40 p-3">
                  <p className="text-label text-tile">{t("leaveConfirm")}</p>
                  <div className="mt-3 flex gap-2">
                    <Button
                      variant="accent"
                      onClick={onLeave}
                      className="min-w-0 flex-1 px-4"
                    >
                      {t("confirmLeave")}
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => setConfirmingLeave(false)}
                      className="min-w-0 flex-1 px-4"
                    >
                      {t("stay")}
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  variant="accent"
                  fullWidth
                  onClick={() => setConfirmingLeave(true)}
                >
                  {t("leave")}
                </Button>
              )}
            </div>
          </div>
        </dialog>
      ) : null}
    </>
  );
}
