"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { audioManager } from "@/lib/audio/audioManager";
import { useAudio } from "@/hooks/useAudio";
import { cn } from "@/lib/format";

/**
 * Compact audio button for Home/Lobby/Game headers. Opens a small popover
 * with mute + music/SFX volume sliders. The mute state and sliders are
 * shared with the in-menu section through the audio manager store.
 */
export function AudioControls({ className }: { className?: string }) {
  const t = useTranslations("Audio");
  const {
    settings,
    toggleMute,
    setMusicVolume,
    setSfxVolume,
  } = useAudio();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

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

  function closeAndFocusTrigger() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <div
      ref={rootRef}
      className={cn("relative", className)}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          closeAndFocusTrigger();
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={t("open")}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          audioManager.playSfx("buttonClick");
          setOpen((wasOpen) => !wasOpen);
        }}
        className="inline-flex h-12 w-12 items-center justify-center rounded-pill border border-glaze/30 bg-raised text-tile transition-colors duration-150 motion-reduce:transition-none hover:bg-tile/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oranje"
      >
        <SpeakerIcon muted={settings.muted} className="h-5 w-5" />
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label={t("title")}
          className="absolute right-0 top-full z-50 mt-2 w-64 rounded-panel border border-glaze/20 bg-raised p-4 shadow-lg shadow-ink/60"
        >
          <AudioPanelContent
            muted={settings.muted}
            musicVolume={settings.musicVolume}
            sfxVolume={settings.sfxVolume}
            onToggleMute={toggleMute}
            onMusicVolume={setMusicVolume}
            onSfxVolume={setSfxVolume}
          />
        </div>
      ) : null}
    </div>
  );
}

/**
 * Inline audio settings for the game menu (room info → language → audio →
 * activity). Same controls as the header popover, in a plain row layout.
 */
export function AudioSettingsSection({ className }: { className?: string }) {
  const t = useTranslations("Audio");
  const {
    settings,
    toggleMute,
    setMusicVolume,
    setSfxVolume,
  } = useAudio();
  return (
    <section aria-label={t("title")} className={className}>
      <AudioPanelContent
        muted={settings.muted}
        musicVolume={settings.musicVolume}
        sfxVolume={settings.sfxVolume}
        onToggleMute={toggleMute}
        onMusicVolume={setMusicVolume}
        onSfxVolume={setSfxVolume}
      />
    </section>
  );
}

function AudioPanelContent({
  muted,
  musicVolume,
  sfxVolume,
  onToggleMute,
  onMusicVolume,
  onSfxVolume,
}: {
  muted: boolean;
  musicVolume: number;
  sfxVolume: number;
  onToggleMute: () => void;
  onMusicVolume: (value: number) => void;
  onSfxVolume: (value: number) => void;
}) {
  const t = useTranslations("Audio");
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-label font-semibold text-tile">{t("title")}</h3>
        <button
          type="button"
          aria-pressed={muted}
          onClick={() => {
            audioManager.playSfx("buttonClick");
            onToggleMute();
          }}
          className={cn(
            "inline-flex min-h-11 items-center gap-2 rounded-pill border px-3 text-caption font-semibold transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oranje",
            muted
              ? "border-oranje/60 bg-oranje/10 text-oranje"
              : "border-glaze/30 text-tile hover:bg-tile/5",
          )}
        >
          <SpeakerIcon muted={muted} className="h-4 w-4" />
          {muted ? t("unmute") : t("mute")}
        </button>
      </div>

      <label className="block">
        <span className="flex items-center justify-between gap-3 text-caption text-glaze">
          <span>{t("music")}</span>
          <span className="tabular-nums">{Math.round(musicVolume * 100)}%</span>
        </span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={musicVolume}
          aria-label={t("musicVolume")}
          onChange={(event) => onMusicVolume(Number(event.target.value))}
          className="mt-1 w-full accent-oranje"
        />
      </label>

      <label className="block">
        <span className="flex items-center justify-between gap-3 text-caption text-glaze">
          <span>{t("sfx")}</span>
          <span className="tabular-nums">{Math.round(sfxVolume * 100)}%</span>
        </span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={sfxVolume}
          aria-label={t("sfxVolume")}
          onChange={(event) => onSfxVolume(Number(event.target.value))}
          onPointerUp={() => audioManager.playSfx("buttonClick")}
          className="mt-1 w-full accent-oranje"
        />
      </label>
    </div>
  );
}

function SpeakerIcon({
  muted,
  className,
}: {
  muted: boolean;
  className?: string;
}) {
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
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      {muted ? (
        <path d="m16 9.5 4.5 5M20.5 9.5l-4.5 5" />
      ) : (
        <>
          <path d="M15.5 9.2a4 4 0 0 1 0 5.6" />
          <path d="M18.2 6.8a7.4 7.4 0 0 1 0 10.4" />
        </>
      )}
    </svg>
  );
}
