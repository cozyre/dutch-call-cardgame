"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { motion, MotionConfig } from "motion/react";
import { useTranslations } from "next-intl";
import type { ConnectionStatus, GameClient } from "@/lib/client/game-client";
import { errorMessage } from "@/i18n/errors";
import { UNKNOWN_NAME, type UiMessage } from "@/i18n/messages";
import { useMessageFormatter } from "@/i18n/use-message";
import type { Action, GameEvent, GameView, Target } from "@/game/types";
import type { LobbyView } from "@/server/protocol";
import { audioManager } from "@/lib/audio/audioManager";
import { useGameSounds } from "@/hooks/useGameSounds";
import { cn } from "@/lib/format";
import { ActivityDrawer } from "./ActivityDrawer";
import { CenterPiles } from "./CenterPiles";
import { ConnectionBanner } from "./ConnectionBanner";
import { CardFlightsLayer, useCardFlights } from "./CardFlights";
import { DealFlightsLayer } from "./DealFlights";
import { DealHandOverlay } from "./DealHandOverlay";
import { useDealAnimation } from "./use-deal-animation";
import { dealDisplayView } from "./deal-schedule";
import { useDiscardImpactBump } from "./use-discard-bump";
import { useOpponentGridHolds } from "./use-opponent-grid-holds";
import { useOwnGridHolds, type OwnGridLandingProbe } from "./use-own-grid-holds";
import {
  captureFlightSources,
  withFocusRect,
  type FlightSources,
} from "./card-flight-dom";
import type { FlightRect } from "./card-flight-specs";
import { DrawnCardFocus } from "./DrawnCardFocus";
import { DutchCallDialog } from "./DutchCallDialog";
import { GameHeader } from "./GameHeader";
import { GameMenu } from "./GameMenu";
import { MatchBanner } from "./MatchBanner";
import { OpponentRail } from "./OpponentRail";
import { GridLandingProbe, PlayerGrid } from "./PlayerGrid";
import { ResultsScreen } from "./ResultsScreen";
import { StatusStrip } from "./StatusStrip";
import { ANNOUNCEMENT_TOTAL_MS, TableAnnouncement } from "./TableAnnouncement";
import { ToastStack } from "./ToastStack";
import {
  describeGameEvent,
  eventTone,
  isRevealDisplayed,
  isSameSlot,
  matchFeedbackFor,
  mergeToast,
  ownCardsHint,
  ownGridGap,
  ownGridSpec,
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
  /** Monotonic counter bumped by RoomView on every `gameStarted` event. */
  dealSignal: number;
  onLeave: () => void;
}

/**
 * The board orchestrator (plan §9). It owns the event/error/status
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
  dealSignal,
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
    title: UiMessage;
    detail: UiMessage;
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

  // Deal-at-start: only starts on a `gameStarted` signal; a reload or
  // mid-game resume never bumps it, so the final layout renders instantly.
  const deal = useDealAnimation({ view, trigger: dealSignal });
  const dealActive =
    deal.active && deal.schedule !== null && deal.snapshot !== null;
  const dealSnapshot = dealActive ? deal.snapshot : null;
  const dealSchedule = dealActive ? deal.schedule : null;
  const dealView =
    dealActive && deal.schedule && deal.snapshot
      ? dealDisplayView(view, deal.schedule, deal.snapshot)
      : view;
  const dealUi: DealUi | null =
    dealActive && dealSchedule && dealSnapshot
      ? {
          landedSelfSlots: dealSnapshot.landedSelfSlots,
          totals: dealSchedule.cardCounts,
          reduced: dealSchedule.reduced,
          fadeMs: dealSchedule.fadeMs,
          shuffleActive:
            !dealSchedule.reduced && dealSnapshot.phase === "intro",
          shuffleMs: dealSchedule.introMs,
        }
      : null;

  useGameSounds({ client, view, dealSchedule });

  /* ------------------------------------------------------------ */
  /* card flights                                                  */
  /* ------------------------------------------------------------ */

  // Pre-action source rects (focus card, clicked/selected hand slot) survive
  // the view update that removes/replaces those DOM nodes; the flight hook
  // resolves destination anchors after the accompanying view commits.
  const flightSourcesRef = useRef<FlightSources | null>(null);
  const { flights, impacts, land, landings } = useCardFlights(
    client,
    view.youId,
    flightSourcesRef,
  );
  // Own-hand holds: reserve the burned slot through the whole correct-guess
  // impact (gap close after the effect), keep the layout spec at the pre-burn
  // count while it is reserved, and withhold appended penalty cards from the
  // hand/layout until their flights land.
  const {
    displayedGrid: ownGrid,
    layoutCount: ownLayoutCount,
    gapSlot: gapOwnSlot,
    hiddenSlots: hiddenOwnSlots,
    landingProbes: ownLandingProbes,
  } = useOwnGridHolds({
    grid: view.myGrid,
    phase: view.phase,
    impacts,
    youId: view.youId,
    landingOwnSlots: landings.ownSlots,
    incomingNewSlotFlights:
      landings.newSlotFlightsByPlayer.get(view.youId) ?? 0,
  });
  // Opponent penalty increases are withheld the same way until their flight
  // lands, so the fan/seat count never jumps ahead of the card.
  const opponentDisplayedCounts = useOpponentGridHolds({
    players: view.players,
    phase: view.phase,
    youId: view.youId,
    incomingNewSlotFlightsByPlayer: landings.newSlotFlightsByPlayer,
  });
  const bumpDiscard = useDiscardImpactBump(impacts);
  const captureSources = useCallback(
    (selectedIndex: number | null) => {
      flightSourcesRef.current = captureFlightSources(
        viewRef.current.youId,
        selectedIndex,
      );
    },
    [],
  );
  const handleFocusRect = useCallback((rect: FlightRect) => {
    flightSourcesRef.current = withFocusRect(flightSourcesRef.current, rect);
  }, []);

  // Keep the discard pile's previous top card visible while a discard flight
  // is active or queued: the new top is already in the view, but hiding it
  // blanked the whole pile for the duration of the flight queue. Only the
  // very first discard (no previous top) hides its landing card.
  const [lastVisibleDiscard, setLastVisibleDiscard] =
    useState<GameView["discardTop"]>(view.discardTop);
  if (
    !landings.discard &&
    lastVisibleDiscard?.cardId !== view.discardTop?.cardId
  ) {
    setLastVisibleDiscard(view.discardTop);
  }
  const shownDiscardTop =
    landings.discard && lastVisibleDiscard
      ? lastVisibleDiscard
      : view.discardTop;
  const hideShownDiscard = landings.discard && !lastVisibleDiscard;

  // The draw pile pops only when its count changes, not when the keyed
  // surface remounts on a step change.
  const previousDrawCountRef = useRef(view.drawPileCount);
  const [popDrawPile, setPopDrawPile] = useState(false);
  useEffect(() => {
    const previous = previousDrawCountRef.current;
    previousDrawCountRef.current = view.drawPileCount;
    if (previous === view.drawPileCount) return;
    setPopDrawPile(true);
    const timer = setTimeout(() => setPopDrawPile(false), 260);
    return () => clearTimeout(timer);
  }, [view.drawPileCount]);

  /* ------------------------------------------------------------ */
  /* action lock + draw-focus stage                                */
  /* ------------------------------------------------------------ */

  // Server-pending action: set when the viewer dispatches an action and
  // cleared on the next error. A fresh view drops it automatically
  // (`pendingView !== view`); pendingView is also reset on the next action.
  const [pendingView, setPendingView] = useState<GameView | null>(null);
  const ownPending = pendingView === view;

  // The view from which this viewer sent `draw`. When the resulting focus
  // view arrives, this flag tells the focus stage to play the lift/flip/grow
  // entrance; a mount mid-awaitChoice (reconnect) has it null and stays
  // settled. Cleared once the entrance finishes (or on refusal).
  const [pendingDrawView, setPendingDrawView] = useState<GameView | null>(null);
  const clearPendingDraw = useCallback(() => setPendingDrawView(null), []);
  useEffect(() => {
    const unsubscribe = client.onError(() => {
      setPendingView(null);
      setPendingDrawView(null);
    });
    return unsubscribe;
  }, [client]);

  // Focus mode is purely derived from the view: the active viewer is in
  // awaitChoice, so only they ever hold a drawnCard. Nothing is dimmed for
  // the other seats — they see the normal table while the actor focuses.
  const drawn = view.drawnCard;
  const focusMode =
    view.phase === "playing" &&
    view.stepKind === "awaitChoice" &&
    view.turnPlayerId === view.youId &&
    drawn !== null;
  const focusEntering = focusMode && pendingDrawView !== null;
  // Inputs stay locked while an action is pending, while the drawn card is
  // still moving to focus, or while any card flight is active or queued —
  // the next operation waits until the animation queue has drained.
  const locked =
    ownPending ||
    (focusMode && pendingDrawView !== null) ||
    landings.busy ||
    dealActive;

  // Swap/Discard live here (not in the keyed GameSurface) because the focus
  // stage stays mounted across the surface's step remount. Same server
  // actions and guards as before — the board never decides a rule.
  const sendDrawnAction = (action: Action) => {
    if (locked) return;
    setPendingView(view);
    client.send(action);
  };
  const onSwapDrawn = () => {
    if (view.selectedIndex === null || !view.canSwapDrawn) return;
    captureSources(view.selectedIndex);
    sendDrawnAction({
      type: "swapDrawn",
      cardIndex: view.selectedIndex,
      gridVersion: view.myGridVersion,
    });
  };
  const onDiscardDrawn = () => {
    if (!view.canDiscardDrawn) return;
    captureSources(view.selectedIndex);
    sendDrawnAction({ type: "discardDrawn" });
  };

  useEffect(() => {
    const pushToast = (message: UiMessage, tone: ToastItem["tone"]) => {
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
        const callerName = caller?.name ?? UNKNOWN_NAME;
        setEventAnnouncement({
          id: announcementId.current,
          title: { key: "Game.announce.dutchTitle" },
          detail:
            event.playerId === viewer.youId
              ? { key: "Game.announce.dutchYouDetail" }
              : {
                  key: "Game.announce.dutchOtherDetail",
                  values: { name: callerName },
                },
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
      audioManager.playSfx("invalidMove");
      pushToast(errorMessage(error.code), "danger");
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
  // round's events. Entering game over also drops any lingering event
  // announcement so "Game over!" owns the table overlay immediately.
  const prevPhase = useRef(view.phase);
  useEffect(() => {
    if (prevPhase.current === "over" && view.phase !== "over") {
      setFeed([]);
      setToasts([]);
      setRematchPending(false);
      setEventAnnouncement(null);
      setQueenSwapNonce(0);
    } else if (prevPhase.current !== "over" && view.phase === "over") {
      setEventAnnouncement(null);
    }
    prevPhase.current = view.phase;
  }, [view.phase]);

  // Event announcements share the table overlay's lifetime (including its
  // short exit animation); once gone the step-driven announcement can take
  // over again.
  useEffect(() => {
    if (!eventAnnouncement) return;
    const timer = setTimeout(
      () => setEventAnnouncement(null),
      ANNOUNCEMENT_TOTAL_MS,
    );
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
  // Game over takes priority over any lingering event announcement so it
  // appears on every finish (including rematches).
  const stepAnnouncement = tableAnnouncementFor(view);
  const announcement = dealActive
    ? null
    : view.phase === "over"
      ? stepAnnouncement
        ? {
            key: `over-${stepKey}`,
            title: stepAnnouncement.title,
            detail: stepAnnouncement.detail,
          }
        : null
      : eventAnnouncement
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
    null;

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

  // Available on both the table and the results screen (language, room info,
  // activity, leave), so the language row can be reached at every phase.
  const menuNode = (
    <GameMenu
      code={code}
      practice={practice}
      settingsLabel={settingsLabel}
      feed={feed}
      onLeave={onLeave}
    />
  );

  return (
    // `reducedMotion="user"` makes every Motion animation below honour the
    // OS setting: transforms/layout flights are skipped (simple fades stay).
    <MotionConfig reducedMotion="user">
      {toastNode}
      {announcement ? (
        <TableAnnouncement
          key={announcement.key}
          title={announcement.title}
          detail={announcement.detail}
        />
      ) : null}
      {/* Top-level, unclipped focus stage above the keyed GameSurface so the
          draw flight survives the surface's step remount. */}
      {focusMode && drawn ? (
        <DrawnCardFocus
          key={drawn.cardId}
          view={view}
          drawn={drawn}
          entering={focusEntering}
          busy={locked}
          onSwap={onSwapDrawn}
          onDiscard={onDiscardDrawn}
          onEnterSettled={clearPendingDraw}
          onFocusRect={handleFocusRect}
        />
      ) : null}
      <CardFlightsLayer flights={flights} impacts={impacts} onLand={land} />
      {dealActive && dealSchedule && dealSnapshot ? (
        <DealFlightsLayer
          schedule={dealSchedule}
          snapshot={dealSnapshot}
          youId={view.youId}
        />
      ) : null}
      {view.phase === "over" ? (
        <ResultsScreen
          view={view}
          isHost={isHost}
          hostName={hostName}
          menu={menuNode}
          pending={rematchPending}
          onRematch={onRematch}
          onLeave={onLeave}
        />
      ) : (
        <GameSurface
          key={stepKey}
          client={client}
          view={dealView}
          now={now}
          menu={menuNode}
          feed={feed}
          focusMode={focusMode}
          locked={locked}
          pendingView={pendingView}
          setPendingView={setPendingView}
          onDrawSent={() => setPendingDrawView(view)}
          discardTop={dealUi ? null : shownDiscardTop}
          suppressDiscardTop={dealUi ? false : hideShownDiscard}
          popDrawPile={dealUi ? false : popDrawPile}
          bumpDiscard={bumpDiscard}
          hiddenOwnSlots={hiddenOwnSlots}
          gapOwnSlot={gapOwnSlot}
          ownGrid={ownGrid}
          ownLayoutCount={ownLayoutCount}
          ownLandingProbes={ownLandingProbes}
          opponentDisplayedCounts={
            dealUi ? undefined : opponentDisplayedCounts
          }
          dealUi={dealUi}
          dealRevealing={deal.revealing}
          onCaptureFlightSource={captureSources}
        />
      )}
    </MotionConfig>
  );
}

/* ------------------------------------------------------------------ */
/* the interactive surface                                             */
/* ------------------------------------------------------------------ */

/** Deal-at-start display overrides passed from GameBoard to the surface. */
interface DealUi {
  landedSelfSlots: ReadonlySet<number>;
  totals: Record<string, number>;
  reduced: boolean;
  fadeMs: number;
  shuffleActive: boolean;
  shuffleMs: number;
}

interface GameSurfaceProps {
  client: GameClient;
  view: GameView;
  now: number;
  menu: ReactNode;
  feed: ToastItem[];
  /** The viewer is in the draw-focus stage (hand + timer stay bright). */
  focusMode: boolean;
  /** Inputs are locked: an action is pending or the drawn card is moving. */
  locked: boolean;
  pendingView: GameView | null;
  setPendingView: (view: GameView | null) => void;
  /** Marks that this viewer just sent `draw` so the focus stage animates in. */
  onDrawSent: () => void;
  /** Discard top to render (the previous top while a flight is incoming). */
  discardTop: GameView["discardTop"];
  /** The discard top is arriving via a Motion flight — keep it hidden. */
  suppressDiscardTop: boolean;
  /** Replay the draw-pile pop (the draw count just changed). */
  popDrawPile: boolean;
  /** Correct-burn impact: tiny discard-top bump. */
  bumpDiscard: boolean;
  /** Own grid slots whose incoming swapped card is still flying in. */
  hiddenOwnSlots: ReadonlySet<number>;
  /** Former slot index reserved while the burned-card gap stays open. */
  gapOwnSlot: number | null;
  /** Own grid to render (withheld penalty cards are omitted until landing). */
  ownGrid: GameView["myGrid"];
  /** Layout count (own cards + reserved gap) used for the grid spec. */
  ownLayoutCount: number;
  /** Future-slot probes for withheld penalty cards awaiting their flights. */
  ownLandingProbes: readonly OwnGridLandingProbe[];
  /** Opponent counts with pending penalty cards withheld until landing. */
  opponentDisplayedCounts?: Readonly<Record<string, number>>;
  /** Deal-at-start display state (null outside the intro deal). */
  dealUi: DealUi | null;
  /** Short post-deal fade-in for the timer / turn indicator. */
  dealRevealing: boolean;
  /** Snapshot the clicked/selected hand slot as a flight source. */
  onCaptureFlightSource: (selectedIndex: number | null) => void;
}

function GameSurface({
  client,
  view,
  now,
  menu,
  feed,
  focusMode,
  locked,
  pendingView,
  setPendingView,
  onDrawSent,
  discardTop,
  suppressDiscardTop,
  popDrawPile,
  bumpDiscard,
  hiddenOwnSlots,
  gapOwnSlot,
  ownGrid,
  ownLayoutCount,
  ownLandingProbes,
  opponentDisplayedCounts,
  dealUi,
  dealRevealing,
  onCaptureFlightSource,
}: GameSurfaceProps) {
  const t = useTranslations("Game.board");
  const format = useMessageFormatter();
  const [queenPicks, setQueenPicks] = useState<Target[]>([]);
  const [peeked, setPeeked] = useState<ReadonlySet<number>>(new Set());
  const [dutchConfirm, setDutchConfirm] = useState(false);
  // Server-pending action (lifted to GameBoard so the focus stage and the
  // hand share one lock). Pending until a fresh view or refusal arrives.
  const ownPending = pendingView === view;
  const [wrongSlot, setWrongSlot] = useState<{ index: number; id: number } | null>(
    null,
  );
  const wrongId = useRef(0);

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

  const send = useCallback((action: Action) => client.send(action), [client]);
  const mine = view.turnPlayerId === view.youId && view.phase === "playing";
  const queenResolver =
    view.stepKind === "awaitQueenSwap" && view.queenResolverId === view.youId;

  /* actions — indices + gridVersion only, never card values */

  /**
   * Queen picks toggle: tapping a picked card un-picks it, a third unpicked
   * card is ignored, and the same slot twice is impossible.
   */
  const toggleQueenTarget = (target: Target) => {
    if (locked) return;
    const already = queenPicks.some((pick) => isSameSlot(pick, target));
    if (!already && queenPicks.length >= 2) return;
    audioManager.playSfx("cardSelect");
    setQueenPicks((picks) => {
      if (picks.some((pick) => isSameSlot(pick, target))) {
        return picks.filter((pick) => !isSameSlot(pick, target));
      }
      if (picks.length >= 2) return picks;
      return [...picks, target];
    });
  };

  const onDutchCall = () => {
    if (locked) return;
    setDutchConfirm(true);
  };

  const onOwnSlot = (index: number) => {
    switch (view.stepKind) {
      case "setupPeek":
      case "awaitPeek": {
        if (locked || view.myPeekTokens <= 0 || peeked.has(index)) return;
        audioManager.playSfx("cardSelect");
        setPeeked((slots) => new Set(slots).add(index));
        send({ type: "peek", cardIndex: index });
        return;
      }
      case "awaitChoice": {
        // Locked while an action is pending or while the drawn card is
        // still flying to focus (no double taps mid-animation).
        if (!mine || locked) return;
        audioManager.playSfx("cardSelect");
        // The selected slot is server-held, so the same tap clears it.
        if (view.selectedIndex === index) {
          send({ type: "clearSelection" });
        } else {
          send({ type: "selectCard", cardIndex: index });
        }
        return;
      }
      case "matchWindow": {
        if (!view.canBurn || locked) return;
        onCaptureFlightSource(index);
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
    if (!view.canDraw || locked) return;
    setPendingView(view);
    onDrawSent();
    send({ type: "draw" });
  };

  const onQueenSwap = () => {
    const [a, b] = queenPicks;
    if (!a || !b || locked) return;
    setPendingView(view);
    send({ type: "queenSwap", a, b });
  };

  const onDeclineQueen = () => {
    if (locked) return;
    setPendingView(view);
    send({ type: "declineQueen" });
  };

  const onFinishMatching = () => {
    if (!view.canFinishMatching || locked) return;
    setPendingView(view);
    send({ type: "finishMatching" });
  };

  /* layout numbers + slot states (pure views of the current view) */

  const desktop = useIsDesktop();
  const shortScreen = useIsShortScreen();
  const compact = !desktop && shortScreen;
  // The layout count includes a reserved correct-burn gap placeholder, so
  // the columns/card size never change mid-effect (or mid-penalty flight).
  const ownSpec = ownGridSpec(ownLayoutCount, desktop, compact);
  const ownGap = ownGridGap(desktop, compact);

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
        // While the drawn card is in flight (or an action is pending) hand
        // cards are inert — no selection can land mid-animation.
        if (!mine || locked) break;
        for (const card of view.myGrid) {
          states[card.index] =
            card.index === view.selectedIndex ? "selected" : "selectable";
        }
        break;
      }
      case "matchWindow": {
        if (!view.canBurn || locked) break;
        for (const card of view.myGrid) {
          states[card.index] = "selectable";
        }
        break;
      }
      case "awaitQueenSwap": {
        if (!queenResolver || locked) break;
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
    locked,
  ]);

  const matchFeedback = matchFeedbackFor(view);
  const baseOwnCardsHint = ownCardsHint(view, mine, queenResolver);
  const ownCardsCaption = dealUi
    ? null
    : ownPending &&
        (view.stepKind === "matchWindow" || view.stepKind === "awaitChoice")
      ? ({ key: "Game.board.checking" } as const)
      : baseOwnCardsHint;
  const ownActionVerb =
    view.stepKind === "setupPeek" || view.stepKind === "awaitPeek"
      ? t("verbs.peek")
      : view.stepKind === "matchWindow"
        ? t("verbs.burn")
        : view.stepKind === "awaitQueenSwap"
          ? t("verbs.pick")
          : t("verbs.select");
  const showBanner = view.stepKind === "matchWindow" && view.matchWindow !== null;

  return (
    <>
      <div className="flex h-dvh flex-col overflow-y-auto overflow-x-hidden">
        <main className="mx-auto flex min-h-0 w-full max-w-[1200px] flex-1 flex-col px-3 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5 md:px-8 md:pb-5 md:pt-3">
          <GameHeader
            view={view}
            now={now}
            focusMode={focusMode}
            menu={menu}
            dealing={dealUi !== null}
            revealing={dealRevealing}
          />

          {/* Focus mode dims/blurs the table behind the scrim; these regions
              become inert so neither pointer nor keyboard can reach them. */}
          <motion.div
            className="mt-2 shrink-0 md:mt-4"
            inert={focusMode ? true : undefined}
            initial={dealUi?.reduced ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            transition={{
              duration: dealUi?.reduced ? dealUi.fadeMs / 1000 : 0,
            }}
          >
            <OpponentRail
              view={view}
              now={now}
              desktop={desktop}
              compact={compact}
              pickingQueenTargets={queenResolver}
              queenPicks={queenPicks}
              onPickOpponent={onPickOpponent}
              dealTotals={dealUi?.totals}
              revealing={dealRevealing}
              displayedCounts={opponentDisplayedCounts}
            />
          </motion.div>

          <div
            className="mt-2 flex min-h-0 flex-1 items-center justify-center md:mt-4"
            inert={focusMode ? true : undefined}
          >
            <CenterPiles
              view={view}
              desktop={desktop}
              compact={compact}
              canDraw={view.canDraw && !locked}
              onDraw={onDraw}
              discardTop={discardTop}
              suppressDiscardTop={suppressDiscardTop}
              popDrawPile={popDrawPile}
              bumpDiscard={bumpDiscard}
              shuffling={dealUi?.shuffleActive ?? false}
              shuffleDurationMs={dealUi?.shuffleMs ?? 500}
            />
          </div>

          {/* compact status / match strip, directly above the hand. While the
              drawn card is focused, its stage owns the actions and the strip
              is hidden (nothing dimmed sits in the hand's place). */}
          <div className="mt-2 shrink-0" inert={focusMode ? true : undefined}>
            {dealUi ? null : showBanner && view.matchWindow ? (
              <MatchBanner
                view={view}
                now={now}
                discardedBy={discardedByName(view)}
                discardedRank={view.matchWindow.rank}
                feedback={matchFeedback}
                pending={locked}
                onFinishMatching={onFinishMatching}
              />
            ) : focusMode ? null : (
              <StatusStrip
                view={view}
                queenPicks={queenPicks}
                pending={locked}
                onDutchCall={onDutchCall}
                onQueenSwap={onQueenSwap}
                onDeclineQueen={onDeclineQueen}
              />
            )}
          </div>

          <section
            data-own-hand-section
            className={cn(
              "mt-2 shrink-0 md:mt-3",
              // Stays bright above the focus scrim (z-30) so the drawn card
              // can be swapped with a hand card.
              focusMode && "relative z-40",
            )}
            aria-label={t("yourCards")}
          >
            <div className="flex items-baseline gap-2">
              <h2 className="text-label font-medium text-tile md:text-body md:font-normal">
                {t("yourCards")}
              </h2>
              {ownCardsCaption ? (
                <p className="min-w-0 truncate text-caption text-glaze">
                  {format(ownCardsCaption)}
                </p>
              ) : null}
            </div>
            <motion.div
              data-own-hand
              className={cn(
                "relative mt-1.5 flex justify-center md:mt-2.5",
                ownLayoutCount > 20 && "max-h-[42dvh] overflow-y-auto",
              )}
              initial={dealUi?.reduced ? { opacity: 0 } : false}
              animate={{ opacity: 1 }}
              transition={{
                duration: dealUi?.reduced ? dealUi.fadeMs / 1000 : 0,
              }}
            >
              <PlayerGrid
                playerId={view.youId}
                grid={ownGrid}
                size={ownSpec.size}
                columns={ownSpec.columns}
                slotStates={ownSlotStates}
                faceSlots={faceSlots}
                onSlotClick={onOwnSlot}
                actionVerb={ownActionVerb}
                gap={ownGap}
                wrongIndex={wrongSlot?.index ?? null}
                hiddenSlots={hiddenOwnSlots}
                gapSlot={gapOwnSlot}
              />
              {dealUi ? (
                <DealHandOverlay
                  cardCount={ownGrid.length}
                  landedSlots={dealUi.landedSelfSlots}
                  size={ownSpec.size}
                  columns={ownSpec.columns}
                  gap={ownGap}
                />
              ) : null}
              {ownLandingProbes.map((probe) => {
                const probeSpec = ownGridSpec(
                  probe.layoutCount,
                  desktop,
                  compact,
                );
                return (
                  <GridLandingProbe
                    key={probe.cardId}
                    playerId={view.youId}
                    count={probe.layoutCount}
                    targetCell={probe.layoutCount - 1}
                    landingIndex={probe.index}
                    size={probeSpec.size}
                    columns={probeSpec.columns}
                    gap={ownGap}
                  />
                );
              })}
            </motion.div>
          </section>
        </main>
      </div>

      <div inert={focusMode ? true : undefined}>
        <ActivityDrawer items={feed} />
      </div>

      {dutchConfirm ? (
        <DutchCallDialog
          view={view}
          onClose={() => setDutchConfirm(false)}
          onConfirm={() => {
            setDutchConfirm(false);
            if (!locked) send({ type: "dutchCall" });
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
  return discarder?.name ?? UNKNOWN_NAME;
}
