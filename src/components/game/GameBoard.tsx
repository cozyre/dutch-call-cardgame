"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ConnectionStatus, GameClient } from "@/lib/client/game-client";
import type { GameEvent, GameView, Target } from "@/game/types";
import type { LobbyView } from "@/server/protocol";
import { cn } from "@/lib/format";
import { ActivityDrawer } from "./ActivityDrawer";
import { CardFlightLayer } from "./CardFlightLayer";
import { CenterPiles } from "./CenterPiles";
import { ConnectionBanner } from "./ConnectionBanner";
import { DrawnCardOverlay } from "./DrawnCardOverlay";
import { DutchCallDialog } from "./DutchCallDialog";
import { GameHeader } from "./GameHeader";
import { GameMenu } from "./GameMenu";
import { MatchBanner } from "./MatchBanner";
import { OpponentRail } from "./OpponentRail";
import { PlayerGrid } from "./PlayerGrid";
import { ResultsScreen } from "./ResultsScreen";
import { StatusStrip } from "./StatusStrip";
import { TableAnnouncement } from "./TableAnnouncement";
import { ToastStack } from "./ToastStack";
import {
  compactMobileOwnGridSpec,
  describeGameEvent,
  desktopOwnGridSpec,
  eventTone,
  formatClock,
  isRevealDisplayed,
  isSameSlot,
  matchFeedbackFor,
  mergeToast,
  mobileOwnGridSpec,
  ownCardsHint,
  tableAnnouncementFor,
  type ToastItem,
} from "./game-ui";
import { useIsDesktop, useIsShortScreen, useNow } from "./use-now";

interface GameBoardProps {
  client: GameClient;
  view: GameView;
  /**
   * `view.serverNow − Date.now()`, captured when the view arrived (see the
   * room page). Added to the ticker so deadlines count down against the
   * server's own timeline and a skewed device clock cannot distort them.
   */
  clockOffset: number;
  code: string;
  settingsLabel: string | null;
  /**
   * The live lobby projection, or null outside a room (practice route).
   * Host identity prefers it (plan §10): a forfeited host transfers the
   * role in the lobby, but the frozen results view still names them host.
   */
  lobby: LobbyView | null;
  /** Practice tables have no room code — the caption reads "Practice table". */
  practice?: boolean;
  onLeave: () => void;
}

/**
 * The board orchestrator (plan §9 / Phase 7). It owns the event/error/status
 * subscriptions, the toast stack and activity log, and the display clock;
 * the inner surface — remounted whenever the step identity changes — holds
 * the transient interaction state (queen picks, peek tracking, drawn-card
 * sheet, in-flight locks).
 *
 * No rule logic lives here: the server executes every timeout, actions carry
 * grid indices + gridVersion only, and feedback comes from `GameView` /
 * `game:event` — a wrong burn is never inferred locally.
 */
export function GameBoard({
  client,
  view,
  clockOffset,
  code,
  settingsLabel,
  lobby,
  practice = false,
  onLeave,
}: GameBoardProps) {
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [feed, setFeed] = useState<ToastItem[]>([]);
  const [rematchPending, setRematchPending] = useState(false);
  // Event-driven announcements (currently the Dutch Call) and a nonce that
  // re-opens the step announcement when the same queen holder resolves a
  // second swap in one turn.
  const [eventAnnouncement, setEventAnnouncement] = useState<{
    id: number;
    title: string;
    detail: string;
  } | null>(null);
  const [queenSwapNonce, setQueenSwapNonce] = useState(0);
  const announcementId = useRef(0);
  const toastId = useRef(0);
  const dismissToast = useCallback((id: number) => {
    setToasts((items) => items.filter((item) => item.id !== id));
  }, []);
  // When the viewer's own burn was applied. A second tap queued behind it
  // arrives with a stale gridVersion; that refusal is noise, not an error.
  const lastOwnBurnAt = useRef(0);

  // Event handlers need the freshest player names without re-subscribing on
  // every view; the ref is updated in an effect, never during render.
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  });

  useEffect(() => {
    const pushToast = (message: string, tone: ToastItem["tone"]) => {
      toastId.current += 1;
      const item: ToastItem = {
        id: toastId.current,
        message,
        tone,
        count: 1,
        at: Date.now(),
      };
      setToasts((items) => mergeToast(items, item, { windowMs: 1_000, max: 2 }));
      setFeed((items) => mergeToast(items, item, { windowMs: 1_000, max: 30 }));
    };

    const unsubscribeEvent = client.onEvent((event: GameEvent) => {
      if (event.type === "burned" && event.playerId === viewRef.current.youId) {
        lastOwnBurnAt.current = Date.now();
      }
      if (event.type === "dutchCalled") {
        const viewer = viewRef.current;
        const caller = viewer.players.find(
          (player) => player.id === event.playerId,
        );
        announcementId.current += 1;
        setEventAnnouncement({
          id: announcementId.current,
          title: "Dutch Call!",
          detail:
            event.playerId === viewer.youId
              ? "You called Dutch — one card left."
              : `${caller?.name ?? "A player"} called Dutch — one card left.`,
        });
      }
      if (event.type === "queenSwapped") {
        // A holder with several queen tokens resolves them one after the
        // other; re-open the step announcement for each swap.
        setQueenSwapNonce((nonce) => nonce + 1);
      }
      const message = describeGameEvent(event, viewRef.current);
      if (message === null) return;
      let tone = eventTone(event);
      if (
        event.type === "burned" &&
        !event.correct &&
        event.playerId === viewRef.current.youId
      ) {
        tone = "danger";
      }
      pushToast(message, tone);
    });
    const unsubscribeError = client.onError((error) => {
      // A refused rematch (wrong phase / too few players) sends no new view,
      // so the error is the only signal that can un-stick Play again.
      setRematchPending(false);
      if (error.code === "STALE_VIEW" && Date.now() - lastOwnBurnAt.current < 2_000) {
        return;
      }
      pushToast(error.message, "danger");
    });
    const unsubscribeStatus = client.onStatus(setStatus);

    return () => {
      unsubscribeEvent();
      unsubscribeError();
      unsubscribeStatus();
    };
  }, [client]);

  // A rematch restarts the game without remounting the board (plan §10), so
  // the new deal starts with an empty feed and toast stack — not the previous
  // round's events.
  const prevPhase = useRef(view.phase);
  useEffect(() => {
    if (prevPhase.current === "over" && view.phase !== "over") {
      setFeed([]);
      setToasts([]);
      setRematchPending(false);
      setEventAnnouncement(null);
      setQueenSwapNonce(0);
    }
    prevPhase.current = view.phase;
  }, [view.phase]);

  // Event announcements share the table overlay's 2.2 s lifetime; once it is
  // gone the step-driven announcement (if any) can take over again.
  useEffect(() => {
    if (!eventAnnouncement) return;
    const timer = setTimeout(() => setEventAnnouncement(null), 2_200);
    return () => clearTimeout(timer);
  }, [eventAnnouncement]);

  /* ------------------------------------------------------------ */
  /* display clock                                                 */
  /* ------------------------------------------------------------ */

  const clockActive =
    view.deadlineAt !== null ||
    view.myGrid.some((card) => card.revealedUntil !== null) ||
    view.players.some((player) => !player.connected);
  const rawNow = useNow(clockActive);
  const now = rawNow + clockOffset;

  const clock =
    view.deadlineAt !== null && view.deadlineAt > now
      ? formatClock(view.deadlineAt - now)
      : null;

  /* ------------------------------------------------------------ */
  /* step identity — resets the inner surface's interaction state   */
  /* ------------------------------------------------------------ */

  const stepKey = [
    view.stepKind,
    view.turnPlayerId ?? "-",
    view.deadlineAt ?? "-",
    view.queenResolverId ?? "-",
    view.matchWindow?.rank ?? "-",
    view.matchWindow?.deadlineAt ?? "-",
  ].join("|");

  // The table overlay lives here, not in the keyed GameSurface: the Dutch
  // Call event arrives in the same update that advances the step, and a
  // surface remount would unmount its listener before the overlay renders.
  const stepAnnouncement = tableAnnouncementFor(view);
  const announcement = eventAnnouncement
    ? {
        key: `event-${eventAnnouncement.id}`,
        title: eventAnnouncement.title,
        detail: eventAnnouncement.detail,
      }
    : stepAnnouncement
      ? {
          key: `step-${stepKey}-${queenSwapNonce}`,
          title: stepAnnouncement.title,
          detail: stepAnnouncement.detail,
        }
      : null;

  const myPlayer = view.players.find((player) => player.id === view.youId);
  const selfDisconnected = myPlayer ? !myPlayer.connected : false;
  const myDisconnectedAt = selfDisconnected ? myPlayer?.disconnectedAt ?? null : null;

  /* ------------------------------------------------------------ */
  /* rematch identity (plan §10)                                   */
  /* ------------------------------------------------------------ */

  // Host identity prefers the lobby: a host who forfeited transfers the role
  // in the lobby, but the frozen results view still names them host — so the
  // lobby is the truth for who may press Play again.
  const isHost = lobby
    ? lobby.youId !== null && lobby.youId === lobby.hostId
    : (view.players.find((player) => player.id === view.youId)?.isHost ?? false);
  const hostName =
    lobby?.players.find((player) => player.isHost)?.name ??
    view.players.find((player) => player.isHost)?.name ??
    "the host";

  // Failures (not host / wrong phase / too few players) arrive through the
  // standard game:error → toast path; no local pre-checks.
  const onRematch = useCallback(() => {
    setRematchPending(true);
    client.rematch();
  }, [client]);

  const connectionNode =
    status !== "connected" || selfDisconnected ? (
      <ConnectionBanner
        status={status}
        disconnectedAt={myDisconnectedAt}
        now={now}
      />
    ) : null;

  const toastNode = (
    <ToastStack
      toasts={toasts}
      onDismiss={dismissToast}
      connection={connectionNode}
    />
  );

  return (
    <>
      {toastNode}
      {/* Kept outside the keyed GameSurface so event-driven card flights
          survive the step transition that follows the event. */}
      <CardFlightLayer client={client} />
      {announcement ? (
        <TableAnnouncement
          key={announcement.key}
          title={announcement.title}
          detail={announcement.detail}
        />
      ) : null}
      {view.phase === "over" ? (
        <ResultsScreen
          view={view}
          isHost={isHost}
          hostName={hostName}
          pending={rematchPending}
          onRematch={onRematch}
          onLeave={onLeave}
        />
      ) : (
        <GameSurface
          key={stepKey}
          client={client}
          view={view}
          now={now}
          clock={clock}
          code={code}
          settingsLabel={settingsLabel}
          practice={practice}
          feed={feed}
          onLeave={onLeave}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* the interactive surface                                             */
/* ------------------------------------------------------------------ */

interface GameSurfaceProps {
  client: GameClient;
  view: GameView;
  now: number;
  clock: string | null;
  code: string;
  settingsLabel: string | null;
  practice: boolean;
  feed: ToastItem[];
  onLeave: () => void;
}

function GameSurface({
  client,
  view,
  now,
  clock,
  code,
  settingsLabel,
  practice,
  feed,
  onLeave,
}: GameSurfaceProps) {
  const [queenPicks, setQueenPicks] = useState<Target[]>([]);
  const [peeked, setPeeked] = useState<ReadonlySet<number>>(new Set());
  const [dutchConfirm, setDutchConfirm] = useState(false);
  const [drawnOpen, setDrawnOpen] = useState(true);
  const [pendingView, setPendingView] = useState<GameView | null>(null);
  // Pending until a fresh server projection (or refusal) arrives. Keying to
  // the view object avoids clearing local state in an effect.
  const ownPending = pendingView === view;
  const [wrongSlot, setWrongSlot] = useState<{ index: number; id: number } | null>(
    null,
  );
  const wrongId = useRef(0);
  const [enterIndex, setEnterIndex] = useState<number | null>(null);

  useEffect(() => {
    const unsubscribe = client.onError(() => setPendingView(null));
    return unsubscribe;
  }, [client]);

  // The viewer's own wrong burn briefly shakes/rings the tapped slot. This is
  // animation-only feedback; the authoritative copy comes from the view.
  useEffect(() => {
    const unsubscribe = client.onEvent((event: GameEvent) => {
      if (event.type !== "burned" || event.playerId !== view.youId) return;
      if (event.correct) {
        setWrongSlot(null);
        return;
      }
      wrongId.current += 1;
      setWrongSlot({ index: event.cardIndex, id: wrongId.current });
    });
    return unsubscribe;
  }, [client, view.youId]);

  useEffect(() => {
    if (!wrongSlot) return;
    const timer = setTimeout(() => setWrongSlot(null), 450);
    return () => clearTimeout(timer);
  }, [wrongSlot]);

  // A grid only grows through a penalty card (a swap keeps its length), so
  // length growth identifies the new slot. Purely visual — the penalty was
  // already applied by the server; the drop-in plays immediately.
  const prevGridLength = useRef<number | null>(null);
  useEffect(() => {
    const previous = prevGridLength.current;
    prevGridLength.current = view.myGrid.length;
    if (previous === null || view.myGrid.length <= previous) return;
    setEnterIndex(view.myGrid.length - 1);
  }, [view.myGrid.length]);

  useEffect(() => {
    if (enterIndex === null) return;
    const timer = setTimeout(() => setEnterIndex(null), 520);
    return () => clearTimeout(timer);
  }, [enterIndex]);

  const send = client.send.bind(client);
  const mine = view.turnPlayerId === view.youId && view.phase === "playing";
  const queenResolver =
    view.stepKind === "awaitQueenSwap" && view.queenResolverId === view.youId;

  /* actions — indices + gridVersion only, never card values */

  /**
   * Queen picks toggle: tapping a picked card un-picks it, a third unpicked
   * card is ignored, and the same slot twice is impossible.
   */
  const toggleQueenTarget = (target: Target) => {
    if (ownPending) return;
    setQueenPicks((picks) => {
      if (picks.some((pick) => isSameSlot(pick, target))) {
        return picks.filter((pick) => !isSameSlot(pick, target));
      }
      if (picks.length >= 2) return picks;
      return [...picks, target];
    });
  };

  const onOwnSlot = (index: number) => {
    switch (view.stepKind) {
      case "setupPeek":
      case "awaitPeek": {
        if (view.myPeekTokens <= 0 || peeked.has(index)) return;
        setPeeked((slots) => new Set(slots).add(index));
        send({ type: "peek", cardIndex: index });
        return;
      }
      case "awaitChoice": {
        if (!mine || ownPending) return;
        setDrawnOpen(true);
        // The selected slot is server-held, so the same tap clears it.
        if (view.selectedIndex === index) {
          send({ type: "clearSelection" });
        } else {
          send({ type: "selectCard", cardIndex: index });
        }
        return;
      }
      case "matchWindow": {
        if (!view.canBurn || ownPending) return;
        setPendingView(view);
        send({
          type: "burn",
          cardIndex: index,
          gridVersion: view.myGridVersion,
        });
        return;
      }
      case "awaitQueenSwap": {
        if (queenResolver) toggleQueenTarget({ playerId: view.youId, cardIndex: index });
        return;
      }
      default:
        return;
    }
  };

  const onPickOpponent = (playerId: string, cardIndex: number) => {
    if (!queenResolver) return;
    toggleQueenTarget({ playerId, cardIndex });
  };

  const onDraw = () => {
    if (!view.canDraw || ownPending) return;
    setPendingView(view);
    send({ type: "draw" });
  };

  const onSwap = () => {
    if (
      view.selectedIndex === null ||
      !view.canSwapDrawn ||
      ownPending
    ) {
      return;
    }
    setPendingView(view);
    send({
      type: "swapDrawn",
      cardIndex: view.selectedIndex,
      gridVersion: view.myGridVersion,
    });
  };

  const onDiscard = () => {
    if (!view.canDiscardDrawn || ownPending) return;
    setPendingView(view);
    send({ type: "discardDrawn" });
  };

  const onQueenSwap = () => {
    const [a, b] = queenPicks;
    if (!a || !b || ownPending) return;
    setPendingView(view);
    send({ type: "queenSwap", a, b });
  };

  const onDeclineQueen = () => {
    if (ownPending) return;
    setPendingView(view);
    send({ type: "declineQueen" });
  };

  const onFinishMatching = () => {
    if (!view.canFinishMatching || ownPending) return;
    setPendingView(view);
    send({ type: "finishMatching" });
  };

  /* layout numbers + slot states (pure views of the current view) */

  const desktop = useIsDesktop();
  const shortScreen = useIsShortScreen();
  const compact = !desktop && shortScreen;
  const ownSpec = desktop
    ? desktopOwnGridSpec(view.myGrid.length)
    : compact
      ? compactMobileOwnGridSpec(view.myGrid.length)
      : mobileOwnGridSpec(view.myGrid.length);

  // The design re-hides a peek after ~3 s (client-side only). The server
  // reveal lasts 8 s (plan A5); `isRevealDisplayed` shows the face for the
  // first 3 s and never past the server window.
  const faceSlots = useMemo(() => {
    const live = new Set<number>();
    for (const card of view.myGrid) {
      if (
        card.revealed !== null &&
        card.revealedUntil !== null &&
        isRevealDisplayed(card.revealedUntil, now)
      ) {
        live.add(card.index);
      }
    }
    return live;
  }, [view.myGrid, now]);

  const ownSlotStates = useMemo<Record<number, "selectable" | "selected" | "muted">>(() => {
    const states: Record<number, "selectable" | "selected" | "muted"> = {};
    switch (view.stepKind) {
      case "setupPeek":
      case "awaitPeek": {
        if (view.myPeekTokens <= 0) break;
        for (const card of view.myGrid) {
          states[card.index] = peeked.has(card.index) ? "muted" : "selectable";
        }
        break;
      }
      case "awaitChoice": {
        if (!mine || ownPending) break;
        for (const card of view.myGrid) {
          states[card.index] =
            card.index === view.selectedIndex ? "selected" : "selectable";
        }
        break;
      }
      case "matchWindow": {
        if (!view.canBurn || ownPending) break;
        for (const card of view.myGrid) {
          states[card.index] = "selectable";
        }
        break;
      }
      case "awaitQueenSwap": {
        if (!queenResolver || ownPending) break;
        for (const card of view.myGrid) {
          const picked = queenPicks.some(
            (pick) => pick.playerId === view.youId && pick.cardIndex === card.index,
          );
          states[card.index] = picked ? "selected" : "selectable";
        }
        break;
      }
      default:
        break;
    }
    return states;
  }, [
    view.stepKind,
    view.myGrid,
    view.myPeekTokens,
    view.canBurn,
    view.youId,
    mine,
    queenResolver,
    view.selectedIndex,
    peeked,
    queenPicks,
    ownPending,
  ]);

  const matchFeedback = matchFeedbackFor(view);
  const baseOwnCardsHint = ownCardsHint(view, mine, queenResolver);
  const ownCardsCaption =
    ownPending &&
    (view.stepKind === "matchWindow" || view.stepKind === "awaitChoice")
      ? "Checking…"
      : baseOwnCardsHint;
  const ownActionVerb =
    view.stepKind === "setupPeek" || view.stepKind === "awaitPeek"
      ? "Peek at"
      : view.stepKind === "matchWindow"
        ? "Burn"
        : view.stepKind === "awaitQueenSwap"
          ? "Pick"
          : "Select";
  const showBanner = view.stepKind === "matchWindow" && view.matchWindow !== null;
  const drawnOverlayOpen =
    view.stepKind === "awaitChoice" &&
    mine &&
    view.drawnCard !== null &&
    drawnOpen;

  return (
    <>
      <div className="flex h-dvh flex-col overflow-y-auto overflow-x-hidden">
        <main className="mx-auto flex min-h-0 w-full max-w-[1200px] flex-1 flex-col px-3 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5 md:px-8 md:pb-5 md:pt-3">
          <GameHeader
            view={view}
            clock={clock}
            menu={
              <GameMenu
                code={code}
                practice={practice}
                settingsLabel={settingsLabel}
                feed={feed}
                onLeave={onLeave}
              />
            }
          />

          <div className="mt-2 shrink-0 md:mt-4">
            <OpponentRail
              view={view}
              now={now}
              desktop={desktop}
              compact={compact}
              pickingQueenTargets={queenResolver}
              queenPicks={queenPicks}
              onPickOpponent={onPickOpponent}
            />
          </div>

          <div className="mt-2 flex min-h-0 flex-1 items-center justify-center md:mt-4">
            <CenterPiles
              view={view}
              desktop={desktop}
              compact={compact}
              highlightDrawn={view.drawnCard !== null && drawnOverlayOpen}
              drawnOpen={drawnOverlayOpen}
              canDraw={view.canDraw && !ownPending}
              onDraw={onDraw}
              onOpenDrawn={() => setDrawnOpen(true)}
            />
          </div>

          {/* compact status / match strip, directly above the hand */}
          <div className="mt-2 shrink-0">
            {showBanner && view.matchWindow ? (
              <MatchBanner
                view={view}
                now={now}
                discardedBy={discardedByName(view)}
                discardedRank={view.matchWindow.rank}
                feedback={matchFeedback}
                onFinishMatching={onFinishMatching}
              />
            ) : drawnOverlayOpen ? (
              <DrawnCardOverlay
                view={view}
                desktop={desktop}
                pending={ownPending}
                onClose={() => setDrawnOpen(false)}
                onSwap={onSwap}
                onDiscard={onDiscard}
              />
            ) : (
              <StatusStrip
                view={view}
                queenPicks={queenPicks}
                drawnOpen={drawnOpen}
                pending={ownPending}
                onOpenDrawn={() => setDrawnOpen(true)}
                onDutchCall={() => setDutchConfirm(true)}
                onQueenSwap={onQueenSwap}
                onDeclineQueen={onDeclineQueen}
              />
            )}
          </div>

          <section className="mt-2 shrink-0 md:mt-3" aria-label="Your cards">
            <div className="flex items-baseline gap-2">
              <h2 className="text-label font-medium text-tile md:text-body md:font-normal">
                Your cards
              </h2>
              {ownCardsCaption ? (
                <p className="min-w-0 truncate text-caption text-glaze">
                  {ownCardsCaption}
                </p>
              ) : null}
            </div>
            <div
              data-own-hand
              className={cn(
                "mt-1.5 flex justify-center md:mt-2.5",
                view.myGrid.length > 20 && "max-h-[42dvh] overflow-y-auto",
              )}
            >
              <PlayerGrid
                playerId={view.youId}
                grid={view.myGrid}
                size={ownSpec.size}
                columns={ownSpec.columns}
                slotStates={ownSlotStates}
                faceSlots={faceSlots}
                onSlotClick={onOwnSlot}
                actionVerb={ownActionVerb}
                gap={desktop ? 12 : compact ? 6 : 8}
                enterIndex={enterIndex}
                wrongIndex={wrongSlot?.index ?? null}
              />
            </div>
          </section>
        </main>
      </div>

      <ActivityDrawer items={feed} />

      {dutchConfirm ? (
        <DutchCallDialog
          view={view}
          onClose={() => setDutchConfirm(false)}
          onConfirm={() => {
            setDutchConfirm(false);
            send({ type: "dutchCall" });
          }}
        />
      ) : null}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

/**
 * Who opened the match window: the turn does not advance until the window
 * closes, so the active player is the discarder (plan A1).
 */
function discardedByName(view: GameView): string {
  const discarder = view.players.find((player) => player.id === view.turnPlayerId);
  return discarder?.name ?? "A player";
}
