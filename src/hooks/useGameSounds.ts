"use client";

import { useEffect, useRef } from "react";
import type { GameClient } from "@/lib/client/game-client";
import type { GameView } from "@/game/types";
import { audioManager } from "@/lib/audio/audioManager";
import { gameOverSfxId, sfxForGameEvent } from "@/lib/audio/sound-map";
import {
  dealSoundTiming,
  type DealSchedule,
} from "@/components/game/deal-schedule";

/**
 * All state-driven table sounds live here, mounted once by `GameBoard`.
 *
 * - Event sounds (`cardDrawn`, `cardDiscarded`, `burned`, `penaltyAdded`,
 *   `queenSwapped`, `dutchCalled`) come from `client.onEvent` so every
 *   player's action is audible, matching the card flights.
 * - State sounds fire on changes only, never on initial mount or during
 *   render; refs keep StrictMode's double effects from double-playing.
 * - The deal-start shuffle plays from the active `DealSchedule` (not the
 *   `gameStarted` event) because the first `gameStarted` can arrive before
 *   `GameBoard` mounts, while rematches keep it mounted. Its window starts
 *   with the first card flight and ends with the deal gesture.
 */
export function useGameSounds({
  client,
  view,
  dealSchedule,
}: {
  client: GameClient | null;
  view: GameView;
  dealSchedule: DealSchedule | null;
}) {
  useEffect(() => {
    if (!client) return;
    return client.onEvent((event) => {
      for (const id of sfxForGameEvent(event)) {
        audioManager.playSfx(id);
      }
    });
  }, [client]);

  const dealActive = dealSchedule !== null;
  useEffect(() => {
    if (!dealSchedule) return;
    return audioManager.playSfxWindow("shuffle", dealSoundTiming(dealSchedule));
  }, [dealSchedule]);

  const previousTurn = useRef<string | null>(view.turnPlayerId);
  const pendingTurn = useRef(false);
  useEffect(() => {
    const wasTurn = previousTurn.current;
    previousTurn.current = view.turnPlayerId;
    const changed =
      view.phase === "playing" &&
      view.turnPlayerId !== null &&
      view.turnPlayerId !== wasTurn;

    if (changed) {
      if (dealActive) pendingTurn.current = true;
      else audioManager.playSfx("turnStart");
    }
    if (!dealActive && pendingTurn.current) {
      pendingTurn.current = false;
      if (view.phase === "playing" && view.turnPlayerId !== null) {
        audioManager.playSfx("turnStart");
      }
    }
  }, [view.turnPlayerId, view.phase, dealActive]);

  const previousPhase = useRef(view.phase);
  useEffect(() => {
    const wasPhase = previousPhase.current;
    previousPhase.current = view.phase;
    if (wasPhase !== "over" && view.phase === "over" && view.result) {
      audioManager.playSfx(gameOverSfxId(view.result, view.youId));
    }
  }, [view.phase, view.result, view.youId]);
}
