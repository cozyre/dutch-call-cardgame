"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, MotionConfig } from "motion/react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/card/Card";
import { CenterPiles } from "@/components/game/CenterPiles";
import { ChipButton } from "@/components/game/ChipButton";
import { CardFlightsLayer, useCardFlights } from "@/components/game/CardFlights";
import { DealFlightsLayer } from "@/components/game/DealFlights";
import { DealHandOverlay } from "@/components/game/DealHandOverlay";
import { dealDisplayView } from "@/components/game/deal-schedule";
import { useDealAnimation } from "@/components/game/use-deal-animation";
import {
  captureFlightSources,
  withFocusRect,
  type FlightSources,
} from "@/components/game/card-flight-dom";
import type { FlightRect } from "@/components/game/card-flight-specs";
import { DrawnCardFocus } from "@/components/game/DrawnCardFocus";
import { GridLandingProbe, PlayerGrid } from "@/components/game/PlayerGrid";
import { useDiscardImpactBump } from "@/components/game/use-discard-bump";
import { useOwnGridHolds } from "@/components/game/use-own-grid-holds";
import {
  ownGridGap,
  ownGridSpec,
  secondsLeft,
} from "@/components/game/game-ui";
import {
  useIsDesktop,
  useIsShortScreen,
  useNow,
} from "@/components/game/use-now";
import type { GameView, Rank, Suit } from "@/game/types";
import { cn } from "@/lib/format";
import { LOCAL_SELF_NAME, messageId, type UiMessage } from "@/i18n/messages";
import { useLiveText } from "@/i18n/use-live-text";
import { useMessageFormatter } from "@/i18n/use-message";

/**
 * /dev/cards — the card-motion lab.
 *
 * A self-contained mock table that runs the REAL `<Card>`, `PlayerGrid`,
 * `CenterPiles` and `DrawnCardFocus` against a hand-built `GameView`, with no
 * server, no room and no rules. Controls trigger each card-flight gesture
 * (draw/focus, swap, discard, correct burn, penalty draw, deal replay) and
 * optional 0.25× slow motion.
 * step's animation so it can be checked on phone and desktop in isolation:
 *
 *  - Step 1: "Draw & focus" (draw flight, flip, grow, dim/blur, tilt,
 *    hand selection lift, Swap / Discard, 30 s timeout).
 *  - Step 2 adds: Discard, Swap, opponent discard/swap flights.
 *  - Steps 3–4 add: Correct burn (green trail, expanding wave/glow,
 *    discard bump) + hand gap close (gap holds through the whole impact,
 *    then slides shut).
 *  - Step 5 adds: Penalty draw (red trail, new hand slot, red pulse glow).
 *  - Step 6 adds: Replay deal (draw-pile shuffle intro, staggered face-down
 *    deal to every seat from a full deck count, pause then unlock) plus a
 *    0.25× slow-motion toggle for every lab animation.
 *
 * Available in production too (the team tests preview deploys on devices);
 * it holds no game state and is marked noindex by the page metadata.
 */

interface MockCard {
  cardId: string;
  rank: Rank;
  suit: Suit;
  value: number;
}

type DrawnMock = MockCard;

const STARTING_HAND: MockCard[] = [
  { cardId: "klab-hand-1", rank: "4", suit: "H", value: 4 },
  { cardId: "klab-hand-2", rank: "9", suit: "S", value: 9 },
  { cardId: "klab-hand-3", rank: "K", suit: "D", value: 13 },
  { cardId: "klab-hand-4", rank: "2", suit: "C", value: 2 },
  { cardId: "klab-hand-5", rank: "Q", suit: "H", value: 10 },
  { cardId: "klab-hand-6", rank: "7", suit: "S", value: 7 },
];

const DRAWN_POOL: Omit<DrawnMock, "cardId">[] = [
  { rank: "4", suit: "H", value: 4 },
  { rank: "K", suit: "D", value: 13 },
  { rank: "A", suit: "S", value: 1 },
  { rank: "K", suit: "C", value: 0 },
  { rank: "J", suit: "C", value: 10 },
  { rank: "10", suit: "H", value: 10 },
];

const DRAWN_MS = 30_000;
const DRAW_COUNT = 24;
const DISCARD_COUNT = 7;

function mockView(input: {
  hand: MockCard[];
  drawn: DrawnMock | null;
  selectedIndex: number | null;
  discardTop: DrawnMock | null;
  discardCount: number;
  drawCount: number;
  deadlineAt: number | null;
}): GameView {
  const focused = input.drawn !== null;
  return {
    youId: "you",
    phase: "playing",
    // The non-focused lab table mirrors a freshly dealt table (setupPeek) so
    // the Replay deal trigger can drive the same schedule hook as the board.
    stepKind: focused ? "awaitChoice" : "setupPeek",
    turnPlayerId: "you",
    deadlineAt: focused ? input.deadlineAt : null,
    drawPileCount: input.drawCount,
    discardPileCount: input.discardCount,
    serverNow: Date.now(),
    discardTop: input.discardTop
      ? {
          cardId: input.discardTop.cardId,
          rank: input.discardTop.rank,
          suit: input.discardTop.suit,
          value: input.discardTop.value,
        }
      : null,
    players: [
      {
        id: "you",
        name: LOCAL_SELF_NAME,
        seat: 0,
        isHost: true,
        connected: true,
        cardCount: input.hand.length,
        disconnectedAt: null,
      },
      { id: "maya", name: "Maya", seat: 1, isHost: false, connected: true, cardCount: 6, disconnectedAt: null },
      { id: "jo", name: "Jo", seat: 2, isHost: false, connected: true, cardCount: 6, disconnectedAt: null },
      { id: "sam", name: "Sam", seat: 3, isHost: false, connected: true, cardCount: 6, disconnectedAt: null },
    ],
    myGrid: input.hand.map((entry, index) => ({
      index,
      cardId: entry.cardId,
      revealed: null,
      revealedUntil: null,
    })),
    drawnCard: focused
      ? {
          cardId: input.drawn!.cardId,
          rank: input.drawn!.rank,
          suit: input.drawn!.suit,
          value: input.drawn!.value,
        }
      : null,
    matchWindow: null,
    canBurn: false,
    canFinishMatching: false,
    myGridVersion: 0,
    myMatch: null,
    selectedIndex: focused ? input.selectedIndex : null,
    activePeeks: [],
    canDraw: !focused && input.drawCount > 0,
    canDiscardDrawn: focused,
    canSwapDrawn: focused && input.hand.length > 0,
    canDutchCall: false,
    myPeekTokens: 0,
    myQueenTokens: 0,
    queenResolverId: null,
    dutchCallerId: null,
    result: null,
  };
}

const OPPONENTS = [
  { id: "maya", name: "Maya" },
  { id: "jo", name: "Jo" },
  { id: "sam", name: "Sam" },
];
const MOCK_OPPONENT_CARDS = 6;

export function CardPlayground() {
  const t = useTranslations("Dev.cards");
  const tBoard = useTranslations("Game.board");
  const format = useMessageFormatter();
  const [hand, setHand] = useState<MockCard[]>(STARTING_HAND);
  const [drawCount, setDrawCount] = useState(DRAW_COUNT);
  const [discardCount, setDiscardCount] = useState(DISCARD_COUNT);
  const [discardTop, setDiscardTop] = useState<DrawnMock | null>(null);
  const [drawn, setDrawn] = useState<DrawnMock | null>(null);
  const [drawSeq, setDrawSeq] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [deadlineAt, setDeadlineAt] = useState<number | null>(null);
  // Lock hand selection while the draw flight is still playing.
  const [entering, setEntering] = useState(false);
  const [lastAction, setLastAction] = useState<UiMessage | null>(null);
  const [resetNonce, setResetNonce] = useState(0);
  // Step 6: Replay deal trigger (monotonic, consumed by useDealAnimation) and
  // the 0.25× slow-motion toggle (4× time scale, applies to the next gesture).
  const [dealTrigger, setDealTrigger] = useState(0);
  const [slowMotion, setSlowMotion] = useState(false);
  const timeScale = slowMotion ? 4 : 1;
  const oppSeq = useRef(0);
  const penaltySeq = useRef(0);

  // The lab feeds card events to the same Motion flight layer as the real
  // board (there is no GameClient here; events are pushed from the buttons).
  const flightSourcesRef = useRef<FlightSources | null>(null);
  const { flights, impacts, land, landings, pushEvent } = useCardFlights(
    null,
    "you",
    flightSourcesRef,
    timeScale,
  );
  const captureSources = (selectedIndex: number | null) => {
    flightSourcesRef.current = captureFlightSources("you", selectedIndex);
  };
  const handleFocusRect = (rect: FlightRect) => {
    flightSourcesRef.current = withFocusRect(flightSourcesRef.current, rect);
  };

  const focused = drawn !== null;
  const now = useNow(focused);
  const desktop = useIsDesktop();
  const shortScreen = useIsShortScreen();
  const compact = !desktop && shortScreen;

  const baseView = mockView({
    hand,
    drawn,
    selectedIndex,
    discardTop,
    discardCount,
    drawCount,
    deadlineAt,
  });
  const deal = useDealAnimation({
    view: baseView,
    trigger: dealTrigger,
    timeScale,
  });
  const dealSchedule = deal.active ? deal.schedule : null;
  const dealSnapshot = deal.active ? deal.snapshot : null;
  const dealActive =
    dealSchedule !== null && dealSnapshot !== null;
  const view =
    dealActive && dealSchedule && dealSnapshot
      ? dealDisplayView(baseView, dealSchedule, dealSnapshot)
      : baseView;
  const reducedDealFadeMs =
    dealActive && dealSchedule?.reduced ? dealSchedule.fadeMs : 0;
  const {
    displayedGrid: ownGrid,
    layoutCount: ownLayoutCount,
    gapSlot,
    hiddenSlots,
    landingProbes,
  } = useOwnGridHolds({
    grid: baseView.myGrid,
    phase: "playing",
    impacts,
    youId: "you",
    landingOwnSlots: landings.ownSlots,
    incomingNewSlotFlights:
      landings.newSlotFlightsByPlayer.get("you") ?? 0,
    resetKey: resetNonce,
  });
  const bumpDiscard = useDiscardImpactBump(impacts);
  const lastActionText = lastAction ? format(lastAction) : "";
  const liveLastAction = useLiveText(
    lastAction ? messageId(lastAction) : "none",
    lastActionText,
  );

  const ownSpec = ownGridSpec(ownLayoutCount, desktop, compact);
  const ownGap = ownGridGap(desktop, compact);

  const remaining =
    deadlineAt !== null && focused
      ? Math.min(DRAWN_MS / 1000, secondsLeft(deadlineAt, now))
      : null;

  const closeFocus = (message: UiMessage | null) => {
    setDrawn(null);
    setSelectedIndex(null);
    setDeadlineAt(null);
    setEntering(false);
    setLastAction(message);
  };

  const discardCard = useCallback(
    (card: DrawnMock, timedOut: boolean) => {
      pushEvent({
        type: "cardDiscarded",
        playerId: "you",
        rank: card.rank,
        suit: card.suit,
        cardIndex: null,
      });
      setDiscardTop(card);
      setDiscardCount((count) => count + 1);
      setDrawn(null);
      setSelectedIndex(null);
      setDeadlineAt(null);
      setEntering(false);
      setLastAction(
        timedOut
          ? { key: "Dev.cards.lastTimeout" }
          : {
              key: "Dev.cards.lastDiscarded",
              values: { rank: card.rank, suit: card.suit, value: card.value },
            },
      );
    },
    [pushEvent],
  );

  const onDraw = () => {
    if (dealActive || focused || entering || landings.busy || drawCount <= 0) return;
    const nextSeq = drawSeq + 1;
    const pool = DRAWN_POOL[drawSeq % DRAWN_POOL.length]!;
    setDrawSeq(nextSeq);
    setDrawn({ cardId: `klab-drawn-${nextSeq}`, ...pool });
    setSelectedIndex(null);
    setDrawCount((count) => count - 1);
    setDeadlineAt(Date.now() + DRAWN_MS);
    setEntering(true);
    setLastAction(null);
  };

  const onDiscard = () => {
    if (dealActive || !drawn || landings.busy) return;
    captureSources(selectedIndex);
    discardCard(drawn, false);
  };

  const onSwap = () => {
    if (
      dealActive ||
      !drawn ||
      selectedIndex === null ||
      !hand[selectedIndex] ||
      landings.busy
    ) {
      return;
    }
    const slot = selectedIndex;
    const incoming = drawn;
    const outgoing = hand[selectedIndex]!;
    captureSources(slot);
    // Mirrors the server's swapDrawn event: the swapped-out slot card goes
    // face-up to the discard pile while the drawn card lands face-down.
    pushEvent({
      type: "cardDiscarded",
      playerId: "you",
      rank: outgoing.rank,
      suit: outgoing.suit,
      cardIndex: slot,
    });
    setHand((cards) =>
      cards.map((entry, index) =>
        index === slot ? { ...incoming } : entry,
      ),
    );
    setDiscardTop(outgoing);
    setDiscardCount((count) => count + 1);
    closeFocus({
      key: "Dev.cards.lastSwapped",
      values: {
        slot: slot + 1,
        rank: outgoing.rank,
        suit: outgoing.suit,
      },
    });
  };

  const onOpponentDiscard = () => {
    if (dealActive || landings.busy) return;
    oppSeq.current += 1;
    const card: MockCard = {
      cardId: `klab-opp-discard-${oppSeq.current}`,
      rank: "9",
      suit: "S",
      value: 9,
    };
    pushEvent({
      type: "cardDiscarded",
      playerId: "maya",
      rank: card.rank,
      suit: card.suit,
      cardIndex: null,
    });
    setDiscardTop(card);
    setDiscardCount((count) => count + 1);
    setLastAction({ key: "Dev.cards.lastOpponentDiscard" });
  };

  const onOpponentSwap = () => {
    if (dealActive || landings.busy) return;
    oppSeq.current += 1;
    const card: MockCard = {
      cardId: `klab-opp-swap-${oppSeq.current}`,
      rank: "K",
      suit: "D",
      value: 13,
    };
    pushEvent({
      type: "cardDiscarded",
      playerId: "jo",
      rank: card.rank,
      suit: card.suit,
      cardIndex: 1,
    });
    setDiscardTop(card);
    setDiscardCount((count) => count + 1);
    setLastAction({ key: "Dev.cards.lastOpponentSwap" });
  };

  const onCorrectBurn = () => {
    if (dealActive || focused || landings.busy || hand.length === 0) return;
    const burnIndex = Math.min(1, hand.length - 1);
    const card = hand[burnIndex];
    if (!card) return;
    captureSources(burnIndex);
    pushEvent({
      type: "burned",
      playerId: "you",
      rank: card.rank,
      correct: true,
      cardIndex: burnIndex,
      penalty: false,
    });
    setHand((cards) => cards.filter((_, index) => index !== burnIndex));
    setDiscardTop(card);
    setDiscardCount((count) => count + 1);
    setLastAction({
      key: "Dev.cards.lastCorrectBurn",
      values: { slot: burnIndex + 1 },
    });
  };

  const onPenaltyDraw = () => {
    if (dealActive || focused || landings.busy || drawCount <= 0) return;
    penaltySeq.current += 1;
    const penalty: MockCard = {
      cardId: `klab-penalty-${penaltySeq.current}`,
      rank: "5",
      suit: "D",
      value: 5,
    };
    pushEvent({ type: "penaltyAdded", playerId: "you" });
    setHand((cards) => [...cards, penalty]);
    setDrawCount((count) => Math.max(0, count - 1));
    setLastAction({ key: "Dev.cards.lastPenaltyDraw" });
  };

  // Mock server timeout: when the 30 s window runs out the focused card is
  // auto-discarded and the focus stage unmounts (the discard flight still
  // starts from the last measured focus rect).
  useEffect(() => {
    if (!drawn || deadlineAt === null) return;
    const card = drawn;
    const timer = window.setTimeout(
      () => discardCard(card, true),
      Math.max(0, deadlineAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [drawn, deadlineAt, discardCard]);

  const resetTable = () => {
    setHand(STARTING_HAND);
    setDrawCount(DRAW_COUNT);
    setDiscardCount(DISCARD_COUNT);
    setDiscardTop(null);
    setDrawn(null);
    setSelectedIndex(null);
    setDeadlineAt(null);
    setEntering(false);
    setLastAction(null);
    setResetNonce((value) => value + 1);
  };

  const onReplayDeal = () => {
    if (dealActive || focused || landings.busy) return;
    resetTable();
    // A freshly dealt table starts with an empty discard pile.
    setDiscardCount(0);
    setLastAction({ key: "Dev.cards.lastDeal" });
    setDealTrigger((value) => value + 1);
  };

  const slotStates: Record<number, "selectable" | "selected"> = {};
  if (focused && !entering && !landings.busy) {
    hand.forEach((_, index) => {
      slotStates[index] = index === selectedIndex ? "selected" : "selectable";
    });
  }

  const onSlotClick = (index: number) => {
    if (dealActive || !focused || entering || landings.busy) return;
    setSelectedIndex((current) => (current === index ? null : index));
  };

  const urgent = remaining !== null && remaining <= 5;

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex h-dvh flex-col overflow-y-auto overflow-x-hidden">
        {/* Lab toolbar — dimmed and inert while a focus animation is open. */}
        <div
          data-card-lab-toolbar
          inert={focused ? true : undefined}
          className="flex shrink-0 flex-wrap items-center gap-2 border-b border-glaze/15 px-3 py-2 md:px-8"
        >
          <p className="mr-auto text-caption font-semibold text-glaze">
            {t("toolbarLabel")}
          </p>
          <ChipButton
            variant="primary"
            onClick={onDraw}
            disabled={dealActive || focused || drawCount <= 0 || landings.busy}
            data-testid="draw-focus"
          >
            {t("drawFocus")}
          </ChipButton>
          <ChipButton
            variant="secondary"
            onClick={onOpponentDiscard}
            disabled={dealActive || focused || landings.busy}
            data-testid="opponent-discard"
          >
            {t("opponentDiscard")}
          </ChipButton>
          <ChipButton
            variant="secondary"
            onClick={onOpponentSwap}
            disabled={dealActive || focused || landings.busy}
            data-testid="opponent-swap"
          >
            {t("opponentSwap")}
          </ChipButton>
          <ChipButton
            variant="secondary"
            onClick={onCorrectBurn}
            disabled={
              dealActive || focused || landings.busy || hand.length === 0
            }
            data-testid="correct-burn"
          >
            {t("correctBurn")}
          </ChipButton>
          <ChipButton
            variant="secondary"
            onClick={onPenaltyDraw}
            disabled={dealActive || focused || landings.busy || drawCount <= 0}
            data-testid="penalty-draw"
          >
            {t("penaltyDraw")}
          </ChipButton>
          <ChipButton
            variant="accent"
            onClick={onReplayDeal}
            disabled={dealActive || focused || landings.busy}
            data-testid="replay-deal"
          >
            {t("replayDeal")}
          </ChipButton>
          <ChipButton
            variant={slowMotion ? "accent" : "secondary"}
            aria-pressed={slowMotion}
            onClick={() => setSlowMotion((value) => !value)}
            data-testid="slow-motion"
          >
            {t("slowMotion")}
          </ChipButton>
          <ChipButton
            variant="secondary"
            onClick={resetTable}
            disabled={dealActive || focused || landings.busy}
          >
            {t("reset")}
          </ChipButton>
          {lastAction ? (
            <p className="w-full text-caption text-tile md:w-auto md:flex-1 md:text-right">
              {lastActionText}
            </p>
          ) : null}
          <span className="sr-only" role="status" aria-live="polite">
            {liveLastAction}
          </span>
        </div>

        <main className="mx-auto flex min-h-0 w-full max-w-[1200px] flex-1 flex-col px-3 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5 md:px-8 md:pb-5 md:pt-3">
          {/* Mock header — same anchors and timer markup as GameHeader. */}
          <header
            data-game-header
            className="flex h-14 shrink-0 items-center gap-2 md:h-16"
          >
            <div
              aria-hidden="true"
              className="order-1 h-12 w-12 shrink-0 rounded-pill border border-glaze/40 bg-raised"
            />
            <div
              className={cn(
                "order-2 flex min-w-0 flex-1 justify-center px-1 text-center md:order-3",
                focused && remaining !== null && "relative z-40",
                deal.revealing && "animate-deal-reveal motion-reduce:animate-none",
              )}
            >
              {focused && remaining !== null ? (
                <div data-turn-timer className="flex min-w-0 flex-col items-center">
                  <span
                    aria-label={format({
                      key: "Dev.cards.timerAria",
                      values: { seconds: remaining },
                    })}
                    className={cn(
                      "inline-flex h-9 min-w-12 items-center justify-center rounded-pill border-2 px-3 text-h2 leading-none font-bold tabular-nums md:h-11 md:min-w-14 md:text-h1",
                      urgent
                        ? "animate-timer-danger border-danger text-danger motion-reduce:animate-none"
                        : "border-oranje text-tile",
                    )}
                  >
                    {remaining}
                  </span>
                  <h1 className="mt-0.5 max-w-[60vw] truncate text-caption text-oranje md:text-label">
                    {format({ key: "Dev.cards.chooseCard" })}
                  </h1>
                </div>
              ) : (
                <h1
                  className={cn(
                    "truncate text-label font-semibold md:text-h2",
                    dealActive ? "text-glaze" : "text-oranje",
                  )}
                >
                  {format(
                    dealActive
                      ? { key: "Game.headline.dealing" }
                      : { key: "Dev.cards.tapDraw" },
                  )}
                </h1>
              )}
            </div>
            <div
              aria-hidden="true"
              className="order-3 h-12 w-12 shrink-0 rounded-pill border border-glaze/40 bg-raised md:order-2"
            />
            <div
              aria-hidden="true"
              className="order-4 hidden shrink-0 md:block md:w-[104px]"
            />
          </header>

          {/* Mock opponents — decorative, mirrors the real rail's footprint.
              During the replay deal, undealt slots show faint outlines and
              each landed card bumps the "N cards" count. */}
          <motion.div
            aria-hidden="true"
            className="mt-2 grid shrink-0 grid-cols-3 gap-1.5 md:mt-4 md:gap-3"
            initial={reducedDealFadeMs > 0 ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            transition={{ duration: reducedDealFadeMs / 1000 }}
          >
            {OPPONENTS.map((player, seat) => {
              const count =
                dealActive && dealSnapshot
                  ? (dealSnapshot.landedByPlayer[player.id] ?? 0)
                  : MOCK_OPPONENT_CARDS;
              return (
                <div
                  key={player.id}
                  data-seat-player={player.id}
                  className="flex min-w-0 flex-col items-center rounded-panel bg-raised px-1 py-1.5 text-center md:items-start md:p-2.5"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-pill bg-delft text-caption font-semibold text-tile md:h-9 md:w-9">
                    {player.name.charAt(0)}
                  </span>
                  <p className="mt-1 w-full truncate text-caption font-medium text-tile">
                    {player.name}
                  </p>
                  <p
                    key={dealActive ? `count-${count}` : "count"}
                    className={cn(
                      "w-full truncate text-[10px] leading-4 text-glaze md:text-caption",
                      dealActive && "animate-pile-pop motion-reduce:animate-none",
                    )}
                  >
                    {format({ key: "Game.seat.cards", values: { count } })}
                  </p>
                  <div className="mt-2 hidden md:flex">
                    {Array.from({ length: MOCK_OPPONENT_CARDS }, (_, index) => {
                      const landed = !dealActive || index < count;
                      return (
                        <div
                          key={index}
                          data-card-player={player.id}
                          data-card-index={index}
                          className="shrink-0"
                          style={{ marginLeft: index === 0 ? 0 : -22 }}
                        >
                          {landed ? (
                            <Card
                              cardId={`klab-opp-${seat}-${index}`}
                              face={null}
                              width={44}
                            />
                          ) : (
                            <div
                              data-card-placeholder
                              className="h-[62px] w-11 rounded-card border border-dashed border-glaze/30 bg-tile/[0.04]"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </motion.div>

          <div
            className="mt-2 flex min-h-0 flex-1 items-center justify-center md:mt-4"
            inert={focused ? true : undefined}
          >
            <CenterPiles
              view={view}
              desktop={desktop}
              compact={compact}
              canDraw={!dealActive && !focused && drawCount > 0 && !landings.busy}
              onDraw={onDraw}
              suppressDiscardTop={dealActive ? false : landings.discard}
              popDrawPile={!dealActive}
              bumpDiscard={bumpDiscard && !dealActive}
              shuffling={
                dealActive && dealSchedule
                  ? !dealSchedule.reduced && dealSnapshot?.phase === "intro"
                  : false
              }
              shuffleDurationMs={dealSchedule?.introMs ?? 500}
            />
          </div>

          <section
            data-own-hand-section
            aria-label={tBoard("yourCards")}
            className={cn(
              "mt-2 shrink-0 md:mt-3",
              focused && "relative z-40",
            )}
          >
            <div className="flex items-baseline gap-2">
              <h2 className="text-label font-medium text-tile md:text-body md:font-normal">
                {tBoard("yourCards")}
              </h2>
              {dealActive ? null : (
                <p className="min-w-0 truncate text-caption text-glaze">
                  {focused
                    ? selectedIndex !== null
                      ? format({
                          key: "Dev.cards.selectedHint",
                          values: { index: selectedIndex + 1 },
                        })
                      : format({ key: "Dev.cards.swapHint" })
                    : format({ key: "Dev.cards.tapDraw" })}
                </p>
              )}
            </div>
            <motion.div
              data-own-hand
              className="relative mt-1.5 flex justify-center md:mt-2.5"
              initial={reducedDealFadeMs > 0 ? { opacity: 0 } : false}
              animate={{ opacity: 1 }}
              transition={{ duration: reducedDealFadeMs / 1000 }}
            >
              <PlayerGrid
                playerId="you"
                grid={ownGrid}
                size={ownSpec.size}
                columns={ownSpec.columns}
                slotStates={dealActive ? {} : slotStates}
                faceSlots={new Set()}
                onSlotClick={onSlotClick}
                actionVerb={tBoard("verbs.select")}
                gap={ownGap}
                hiddenSlots={hiddenSlots}
                gapSlot={gapSlot}
              />
              {dealActive && dealSnapshot ? (
                <DealHandOverlay
                  cardCount={ownGrid.length}
                  landedSlots={dealSnapshot.landedSelfSlots}
                  size={ownSpec.size}
                  columns={ownSpec.columns}
                  gap={ownGap}
                />
              ) : null}
              {landingProbes.map((probe) => {
                const probeSpec = ownGridSpec(
                  probe.layoutCount,
                  desktop,
                  compact,
                );
                return (
                  <GridLandingProbe
                    key={probe.cardId}
                    playerId="you"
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

        {drawn ? (
          <DrawnCardFocus
            key={drawn.cardId}
            view={view}
            drawn={{
              cardId: drawn.cardId,
              rank: drawn.rank,
              suit: drawn.suit,
              value: drawn.value,
            }}
            entering={entering}
            busy={landings.busy}
            onSwap={onSwap}
            onDiscard={onDiscard}
            onEnterSettled={() => setEntering(false)}
            onFocusRect={handleFocusRect}
          />
        ) : null}
      </div>
      <CardFlightsLayer
        flights={flights}
        impacts={impacts}
        onLand={land}
        timeScale={timeScale}
      />
      {dealActive && dealSchedule && dealSnapshot ? (
        <DealFlightsLayer
          schedule={dealSchedule}
          snapshot={dealSnapshot}
          youId="you"
        />
      ) : null}
    </MotionConfig>
  );
}
