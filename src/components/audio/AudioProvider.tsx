"use client";

import { useEffect, type ReactNode } from "react";
import { audioManager } from "@/lib/audio/audioManager";

const UNLOCK_EVENTS = ["pointerdown", "touchend", "click", "keydown"] as const;

/**
 * Mount once in the root layout. Initialises the client-only audio manager
 * and unlocks playback on the first user interaction (capture phase, so the
 * first click's own handler already plays its sound).
 */
export function AudioProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    audioManager.init();
    const unlock = () => audioManager.unlock();
    for (const event of UNLOCK_EVENTS) {
      window.addEventListener(event, unlock, { capture: true });
    }
    return () => {
      for (const event of UNLOCK_EVENTS) {
        window.removeEventListener(event, unlock, { capture: true });
      }
    };
  }, []);

  return <>{children}</>;
}
