"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { GameBoard } from "@/components/game/GameBoard";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { audioManager } from "@/lib/audio/audioManager";
import { useMusic } from "@/hooks/useAudio";
import { LobbyFooter } from "@/components/lobby/LobbyFooter";
import { LobbyHeader } from "@/components/lobby/LobbyHeader";
import { PlayerList } from "@/components/lobby/PlayerList";
import { RoomCodePanel } from "@/components/lobby/RoomCodePanel";
import { PracticePanel } from "@/components/lobby/PracticePanel";
import { SettingsPanel } from "@/components/lobby/SettingsPanel";
import { getGameClient } from "@/lib/client/socket-client";
import {
  getLocalGameClient,
  maxBotsForSettings,
  MAX_BOTS,
  MIN_BOTS,
} from "@/lib/client/local-client";
import { getPracticeGameClient } from "@/lib/client/practice-client";
import {
  clearSeatToken,
  loadPlayerName,
  loadSeatToken,
  savePlayerName,
} from "@/lib/client/storage";
import { normaliseRoomCode } from "@/lib/format";
import { LOCAL_SELF_NAME, messageId, type UiMessage } from "@/i18n/messages";
import { errorMessage } from "@/i18n/errors";
import { useLiveText } from "@/i18n/use-live-text";
import { useMessageFormatter } from "@/i18n/use-message";
import { DIFFICULTY_PRESETS } from "@/game/difficulty";
import type { SettingsError } from "@/game/difficulty";
import type { DifficultyPreset, GameSettings, GameView } from "@/game/types";
import type { LobbyView } from "@/server/protocol";
import type { GameClient } from "@/lib/client/game-client";
import type { GameError } from "@/lib/client/game-client";

/**
 * How the room is played:
 * - `network` — the real Socket.io transport (production);
 * - `local` — the dev harness, `/room/CODE?local=1`, three simulated
 *   opponents in-process;
 * - `practice` — the plan §13 exception: the same in-process client opened
 *   as a product entry (`/practice`). Like `local`, but it seats you
 *   automatically in the lobby and never touches seat-token storage.
 */
type RoomMode = "network" | "local" | "practice";

interface RoomViewProps {
  code: string;
  mode: RoomMode;
}

export function RoomView({ code: rawCode, mode }: RoomViewProps) {
  const router = useRouter();
  const t = useTranslations("Lobby.join");
  const tSettings = useTranslations("Lobby.settings.choices");
  const format = useMessageFormatter();
  const code = normaliseRoomCode(rawCode);
  const localDev = mode === "local";
  const practice = mode === "practice";
  const client = useMemo<GameClient>(
    () =>
      practice
        ? getPracticeGameClient()
        : localDev
          ? getLocalGameClient()
          : getGameClient(),
    [practice, localDev],
  );

  const [lobby, setLobby] = useState<LobbyView | null>(client.getCachedLobby());
  const [view, setView] = useState<GameView | null>(client.getCachedView());
  useMusic(view && view.phase !== "lobby" ? "game" : "menu");
  // Incremented on every `gameStarted` event. RoomView is mounted before the
  // first deal (and across rematches), so it catches the event even when the
  // fresh view mounts GameBoard only after the event has already fired.
  const [dealSignal, setDealSignal] = useState(0);
  // Deadlines count down against the server's own timeline, so a skewed
  // device clock cannot distort a countdown (the approved `serverNow`). The
  // offset is captured when a view arrives — an event handler, the only
  // place `Date.now()` may be called — and handed to the board as a plain
  // number so no render ever reads the wall clock.
  const [clockOffset, setClockOffset] = useState(0);
  const [name, setName] = useState(() => loadPlayerName());
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<UiMessage | null>(null);
  const [nameError, setNameError] = useState(false);
  const [settingsError, setSettingsError] = useState<SettingsError[]>([]);
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const [selectedPreset, setSelectedPreset] = useState<DifficultyPreset | "custom">("normal");
  const [customCards, setCustomCards] = useState(6);
  const [customDecks, setCustomDecks] = useState(1);
  const errorText = error ? format(error) : "";
  const liveError = useLiveText(
    error ? messageId(error) : "room-error:none",
    errorText,
  );

  useEffect(() => {
    const unsubscribeLobby = client.onLobby((next) => {
      setLobby(next);
      setSelectedPreset(next.settings.preset === "custom" ? "custom" : next.settings.preset);
      setCustomCards(next.settings.cardsPerPlayer);
      setCustomDecks(next.settings.deckCount);
    });
    const unsubscribeView = client.onView((next) => {
      setClockOffset(next.serverNow - Date.now());
      setView(next);
    });
    const unsubscribeSettings = client.onSettingsError((errors) =>
      setSettingsError(errors),
    );
    const unsubscribeError = client.onError((err) => setError(errorMessage(err.code)));
    const unsubscribeEvent = client.onEvent((event) => {
      if (event.type === "gameStarted") setDealSignal((count) => count + 1);
    });

    client.connect();

    const seat = client.getSeat();
    if (practice) {
      // Practice seats you automatically: no join form, no seat-token
      // storage. The generated room code stays invisible — the board
      // header shows "Practice table".
      if (!seat) {
        void client.createRoom(loadPlayerName() || LOCAL_SELF_NAME);
      }
    } else if (localDev) {
      // The dev harness seats you straight at a fresh local table.
      if (!seat || seat.code !== code) {
        void client.resumeRoom(code, "local-dev-seat");
      }
    } else {
      const token = loadSeatToken(code);
      if (token && (!seat || seat.code !== code)) {
        client.resumeRoom(code, token).catch(() => {
          clearSeatToken(code);
        });
      }
    }

    return () => {
      unsubscribeLobby();
      unsubscribeView();
      unsubscribeSettings();
      unsubscribeError();
      unsubscribeEvent();
    };
  }, [client, code, localDev, practice]);

  async function onJoin() {
    setError(null);
    setNameError(false);
    const trimmed = name.trim();
    if (!trimmed) {
      audioManager.playSfx("invalidMove");
      setNameError(true);
      return;
    }
    savePlayerName(trimmed);
    setJoining(true);
    try {
      await client.joinRoom(code, trimmed);
    } catch (err) {
      audioManager.playSfx("invalidMove");
      const e = err as GameError;
      setError(e.code ? errorMessage(e.code) : { key: "Lobby.join.fallback" });
    } finally {
      setJoining(false);
    }
  }

  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  function copy(text: string, kind: "code" | "link") {
    void navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopied(kind);
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        copyTimerRef.current = setTimeout(() => setCopied(null), 1500);
      })
      .catch(() => {
        setCopied(null);
      });
  }

  function onLeave() {
    client.leaveRoom();
    // A practice seat was never stored, so there is no token to clear.
    if (!practice) clearSeatToken(code);
    router.push("/");
  }

  function sendSettings(next: GameSettings) {
    setSettingsError([]);
    client.updateSettings(next);
  }

  function onPreset(next: DifficultyPreset) {
    setSelectedPreset(next);
    sendSettings({ ...DIFFICULTY_PRESETS[next], preset: next });
  }

  function onCustom() {
    setSelectedPreset("custom");
    sendSettings({
      cardsPerPlayer: customCards,
      deckCount: customDecks,
      preset: "custom",
    });
  }

  function onCustomCards(cards: number) {
    setCustomCards(cards);
    sendSettings({ cardsPerPlayer: cards, deckCount: customDecks, preset: "custom" });
  }

  function onCustomDecks(decks: number) {
    setCustomDecks(decks);
    sendSettings({ cardsPerPlayer: customCards, deckCount: decks, preset: "custom" });
  }

  const settingsLabel = lobby
    ? tSettings(`${lobby.settings.preset}.label`)
    : null;

  if (view && view.phase !== "lobby") {
    return (
      <GameBoard
        client={client}
        view={view}
        clockOffset={clockOffset}
        code={code}
        lobby={lobby}
        practice={practice}
        settingsLabel={settingsLabel}
        dealSignal={dealSignal}
        onLeave={onLeave}
      />
    );
  }

  const players = lobby?.players ?? [];
  const isHost = lobby !== null && lobby.youId !== null && lobby.youId === lobby.hostId;
  const minPlayers = lobby?.minPlayers ?? 3;
  const maxPlayers = lobby?.maxPlayers ?? 6;
  // Practice tables are you + 2–5 bots; the settings' centre-pile budget can
  // lower the upper bound, so the stepper mirrors what is actually allowed.
  const botCount = Math.max(0, players.length - 1);
  const maxBots = lobby ? maxBotsForSettings(lobby.settings) : MAX_BOTS;
  const shareLink =
    typeof window === "undefined" ? "" : `${window.location.origin}/?room=${code}`;

  return (
    <main className="mx-auto min-h-dvh w-full max-w-[1200px] px-6 pt-8 pb-10 md:px-0 md:pt-14">
      <LobbyHeader onLeave={onLeave} />

      {!lobby || lobby.youId === null || players.length === 0 ? (
        practice ? null : (
          // Practice seats you before this can render, so the join form
          // only belongs to network and local rooms.
          <section className="mt-5 rounded-panel bg-raised p-6 md:mt-8 md:max-w-[482px]">
            <h2 className="text-h2 text-tile">{t("title")}</h2>
            <p className="mt-1 text-label text-glaze">
              {t("body")}
            </p>
            <div className="mt-4 flex flex-col gap-3">
              <TextField
                label={t("nameLabel")}
                placeholder={t("namePlaceholder")}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (nameError) setNameError(false);
                }}
                maxLength={24}
                error={nameError ? t("enterName") : null}
              />
              <Button
                variant="primary"
                fullWidth
                onClick={onJoin}
                disabled={joining}
              >
                {joining ? t("joining") : t("button")}
              </Button>
              {error ? (
                <p className="text-caption text-danger">{errorText}</p>
              ) : null}
              <p className="sr-only" role="alert">{liveError}</p>
            </div>
          </section>
        )
      ) : (
        <div className="mt-5 flex flex-col gap-[22px] md:mt-8 md:flex-row md:items-start md:gap-[42px]">
          <div className="flex flex-col gap-[22px] md:w-[518px] md:flex-none md:gap-[26px]">
            {practice ? (
              <PracticePanel
                botCount={botCount}
                minBots={MIN_BOTS}
                maxBots={maxBots}
                onBotCount={(count) => client.setBotCount?.(count)}
              />
            ) : (
              <RoomCodePanel
                code={code}
                copied={copied}
                onCopy={(kind) => copy(kind === "code" ? code : shareLink, kind)}
              />
            )}
            <PlayerList
              players={players}
              youId={lobby.youId}
              maxPlayers={maxPlayers}
              practice={practice}
            />
          </div>
          <div className="flex flex-col gap-[22px] md:min-w-0 md:flex-1 md:gap-[26px]">
            <SettingsPanel
              settings={lobby.settings}
              isHost={isHost}
              preset={selectedPreset}
              customCards={customCards}
              customDecks={customDecks}
              errors={settingsError}
              onPreset={onPreset}
              onCustom={onCustom}
              onCustomCards={onCustomCards}
              onCustomDecks={onCustomDecks}
            />
            <LobbyFooter
              isHost={isHost}
              canStart={lobby.canStart}
              playerCount={players.length}
              minPlayers={minPlayers}
              error={error}
              onStart={() => client.send({ type: "startGame" })}
            />
          </div>
        </div>
      )}
    </main>
  );
}
