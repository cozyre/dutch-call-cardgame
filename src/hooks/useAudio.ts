"use client";

import { useEffect, useSyncExternalStore } from "react";
import { audioManager } from "@/lib/audio/audioManager";
import type { MusicId, SfxId } from "@/lib/audio/sounds";

// Stable references (safe to use in dependency arrays).
export const audioApi = {
  playSfx: (id: SfxId) => audioManager.playSfx(id),
  playMusic: (id: MusicId) => audioManager.playMusic(id),
  stopMusic: (fadeMs?: number) => audioManager.stopMusic(fadeMs),
  toggleMute: () => audioManager.toggleMute(),
  setMuted: (muted: boolean) => audioManager.setMuted(muted),
  setMusicVolume: (value: number) => audioManager.setMusicVolume(value),
  setSfxVolume: (value: number) => audioManager.setSfxVolume(value),
};

export function useAudioSettings() {
  return useSyncExternalStore(
    audioManager.subscribe,
    audioManager.getSettings,
    audioManager.getServerSettings, // matches SSR defaults: no hydration mismatch
  );
}

export function useAudio() {
  const settings = useAudioSettings();
  return { settings, ...audioApi };
}

/** Declare which track a screen wants. Same track is a no-op; changing crossfades. */
export function useMusic(track: MusicId | null) {
  useEffect(() => {
    if (track) audioManager.playMusic(track);
    else audioManager.stopMusic();
  }, [track]);
}
