"use client";

import { useEffect, useState } from "react";
import { MotionConfig } from "motion/react";
import { Card } from "@/components/card/Card";
import { CenterPiles } from "@/components/game/CenterPiles";
import { ChipButton } from "@/components/game/ChipButton";
import { DrawnCardFocus } from "@/components/game/DrawnCardFocus";
import { PlayerGrid } from "@/components/game/PlayerGrid";
import {
  compactMobileOwnGridSpec,
  desktopOwnGridSpec,
  mobileOwnGridSpec,
  secondsLeft,
} from "@/components/game/game-ui";
import {
  useIsDesktop,
  useIsShortScreen,
  useNow,
} from "@/components/game/use-now";
import type { GameView, Rank, Suit } from "@/game/types";
import { cn } from "@/lib/format";

/**
 * /dev/cards — the card-motion lab (Phase 8).
 *
 * A self-contained mock table that runs the REAL `<Card>`, `PlayerGrid`,
 * `CenterPiles` and `DrawnCardFocus` against a hand-built `GameView`, with no
 * server, no room and no rules. Each step adds a button that triggers that
 * step's animation so it can be checked on phone and desktop in isolation:
 *
 *  - Step 1: "Draw & focus" (draw flight, flip, grow, dim/blur, tilt,
 *    hand selection lift, Swap / Discard, 30 s timeout).
 *  - Step 2 adds: Discard, Swap, opponent discard/swap flights.
 *  - Step 3 adds: correct burn + gap close.
 *
 * Available in production too (the team tests preview deploys on devices);
 * it holds no game state and is marked noindex by the page metadata.
 */

interface MockCard {
  cardId: string;
  rank: Rank;
  suit: Suit;
}

interface DrawnMock extends MockCard {
  value: number;
}

const STARTING_HAND: MockCard[] = [
  { cardId: "klab-hand-1", rank: "4", suit: "H" },
  { cardId: "klab-hand-2", rank: "9", suit: "S" },
  { cardId: "klab-hand-3", rank: "K", suit: "D" },
  { cardId: "klab-hand-4", rank: "2", suit: "C" },
  { cardId: "klab-hand-5", rank: "Q", suit: "H" },
  { cardId: "klab-hand-6", rank: "7", suit: "S" },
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
    stepKind: focused ? "awaitChoice" : "turnStart",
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
        name: "You",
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

export function CardPlayground() {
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
  const [lastAction, setLastAction] = useState<string | null>(null);

  const focused = drawn !== null;
  const now = useNow(focused);
  const desktop = useIsDesktop();
  const shortScreen = useIsShortScreen();
  const compact = !desktop && shortScreen;

  const view = mockView({
    hand,
    drawn,
    selectedIndex,
    discardTop,
    discardCount,
    drawCount,
    deadlineAt,
  });

  const ownSpec = desktop
    ? desktopOwnGridSpec(hand.length)
    : compact
      ? compactMobileOwnGridSpec(hand.length)
      : mobileOwnGridSpec(hand.length);

  const remaining =
    deadlineAt !== null && focused
      ? Math.min(DRAWN_MS / 1000, secondsLeft(deadlineAt, now))
      : null;

  const closeFocus = (message: string) => {
    setDrawn(null);
    setSelectedIndex(null);
    setDeadlineAt(null);
    setEntering(false);
    setLastAction(message);
  };

  const onDraw = () => {
    if (focused || entering || drawCount <= 0) return;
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

  const finishDiscard = (timedOut = false) => {
    if (!drawn) return;
    setDiscardTop(drawn);
    setDiscardCount((count) => count + 1);
    closeFocus(
      timedOut
        ? "Turn timer expired — server auto-discarded the focused card."
        : `Discarded ${drawn.rank} of ${drawn.suit} (${drawn.value} points).`,
    );
  };

  const onDiscard = () => finishDiscard(false);

  const onSwap = () => {
    if (!drawn || selectedIndex === null || !hand[selectedIndex]) return;
    const slot = selectedIndex;
    const incoming = drawn;
    const slotLabel = `card ${slot + 1}`;
    setHand((cards) =>
      cards.map((entry, index) =>
        index === slot
          ? { cardId: incoming.cardId, rank: incoming.rank, suit: incoming.suit }
          : entry,
      ),
    );
    closeFocus(`Swapped: drawn card went face down into ${slotLabel}.`);
  };

  // Mock server timeout: when the 30 s window runs out the focused card is
  // auto-discarded and the focus stage unmounts (even mid-animation).
  useEffect(() => {
    if (!drawn || deadlineAt === null) return;
    const card = drawn;
    const timer = window.setTimeout(
      () => {
        setDiscardTop(card);
        setDiscardCount((count) => count + 1);
        setDrawn(null);
        setSelectedIndex(null);
        setDeadlineAt(null);
        setEntering(false);
        setLastAction(
          "Turn timer expired — server auto-discarded the focused card.",
        );
      },
      Math.max(0, deadlineAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [drawn, deadlineAt]);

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
  };

  const slotStates: Record<number, "selectable" | "selected"> = {};
  if (focused && !entering) {
    hand.forEach((_, index) => {
      slotStates[index] = index === selectedIndex ? "selected" : "selectable";
    });
  }

  const onSlotClick = (index: number) => {
    if (!focused || entering) return;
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
            Card motion lab · Step 1
          </p>
          <ChipButton
            variant="primary"
            onClick={onDraw}
            disabled={focused || drawCount <= 0}
            data-testid="draw-focus"
          >
            Draw &amp; focus
          </ChipButton>
          <ChipButton
            variant="secondary"
            onClick={resetTable}
            disabled={focused}
          >
            Reset table
          </ChipButton>
          {lastAction ? (
            <p
              role="status"
              className="w-full text-caption text-tile md:w-auto md:flex-1 md:text-right"
            >
              {lastAction}
            </p>
          ) : null}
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
              )}
            >
              {focused && remaining !== null ? (
                <div data-turn-timer className="flex min-w-0 flex-col items-center">
                  <span
                    aria-label={`${remaining} seconds remaining`}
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
                    Choose a card
                  </h1>
                </div>
              ) : (
                <h1 className="truncate text-label font-semibold text-oranje md:text-h2">
                  Tap the draw pile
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

          {/* Mock opponents — decorative, mirrors the real rail's footprint. */}
          <div
            aria-hidden="true"
            className="mt-2 grid shrink-0 grid-cols-3 gap-1.5 md:mt-4 md:gap-3"
          >
            {OPPONENTS.map((player, seat) => (
              <div
                key={player.id}
                className="flex min-w-0 flex-col items-center rounded-panel bg-raised px-1 py-1.5 text-center md:items-start md:p-2.5"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-pill bg-delft text-caption font-semibold text-tile md:h-9 md:w-9">
                  {player.name.charAt(0)}
                </span>
                <p className="mt-1 w-full truncate text-caption font-medium text-tile">
                  {player.name}
                </p>
                <p className="hidden w-full truncate text-caption text-glaze md:block">
                  6 cards
                </p>
                <div className="mt-2 hidden md:flex">
                  {Array.from({ length: 5 }, (_, index) => (
                    <div
                      key={index}
                      className="shrink-0"
                      style={{ marginLeft: index === 0 ? 0 : -22 }}
                    >
                      <Card
                        cardId={`klab-opp-${seat}-${index}`}
                        face={null}
                        width={44}
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div
            className="mt-2 flex min-h-0 flex-1 items-center justify-center md:mt-4"
            inert={focused ? true : undefined}
          >
            <CenterPiles
              view={view}
              desktop={desktop}
              compact={compact}
              canDraw={!focused && drawCount > 0}
              onDraw={onDraw}
            />
          </div>

          <section
            data-own-hand-section
            aria-label="Your cards"
            className={cn(
              "mt-2 shrink-0 md:mt-3",
              focused && "relative z-40",
            )}
          >
            <div className="flex items-baseline gap-2">
              <h2 className="text-label font-medium text-tile md:text-body md:font-normal">
                Your cards
              </h2>
              <p className="min-w-0 truncate text-caption text-glaze">
                {focused
                  ? selectedIndex !== null
                    ? `Card ${selectedIndex + 1} selected — Swap, or discard the drawn card`
                    : "Tap a card to swap with the drawn card"
                  : "Tap the draw pile"}
              </p>
            </div>
            <div data-own-hand className="mt-1.5 flex justify-center md:mt-2.5">
              <PlayerGrid
                playerId="you"
                grid={view.myGrid}
                size={ownSpec.size}
                columns={ownSpec.columns}
                slotStates={slotStates}
                faceSlots={new Set()}
                onSlotClick={onSlotClick}
                actionVerb="Select"
                gap={desktop ? 12 : compact ? 6 : 8}
              />
            </div>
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
            busy={false}
            onSwap={onSwap}
            onDiscard={onDiscard}
            onEnterSettled={() => setEntering(false)}
          />
        ) : null}
      </div>
    </MotionConfig>
  );
}
