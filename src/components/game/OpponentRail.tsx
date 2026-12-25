"use client";

import { useTranslations } from "next-intl";
import { Avatar } from "@/components/ui/Avatar";
import { useMessageFormatter } from "@/i18n/use-message";
import { Card } from "@/components/card/Card";
import { cn } from "@/lib/format";
import { peekBadgeFor, peekSlotsFor, seatStatus } from "./game-ui";
import { useIsWide } from "./use-now";
import type { GameView, Target } from "@/game/types";

interface OpponentRailProps {
  view: GameView;
  now: number;
  desktop: boolean;
  /** Short viewport: tighter seats so the table stays one screen. */
  compact: boolean;
  /**
   * When the viewer is resolving a queen swap, opponent cards become
   * pickable — on mobile the rail expands to show the grids (the design's
   * ability prompts reuse the same tokens).
   */
  pickingQueenTargets: boolean;
  queenPicks: Target[];
  onPickOpponent: (playerId: string, cardIndex: number) => void;
  /**
   * Deal-at-start (Step 6): planned card count per opponent. Present only
   * while the intro deal is running — the rail renders faint empty-slot
   * outlines for the undealt cards and bumps each "N cards" count as cards
   * land. Omitted in normal play.
   */
  dealTotals?: Record<string, number>;
  /** Post-deal fade-in for the active-turn ring. */
  revealing?: boolean;
  /**
   * Counts to display per player. Penalty increases are withheld here until
   * their card flight lands (see `useOpponentGridHolds`).
   */
  displayedCounts?: Readonly<Record<string, number>>;
}

/**
 * The opponents around the top of the table. Desktop spreads every seat in
 * one row with compact overlapping S-card backs (no sidebar); mobile keeps
 * the one-row seat strip. During a queen swap, opponent grids expand into
 * full ≥44 px tap targets.
 */
export function OpponentRail({
  view,
  now,
  desktop,
  compact,
  pickingQueenTargets,
  queenPicks,
  onPickOpponent,
  dealTotals,
  revealing = false,
  displayedCounts,
}: OpponentRailProps) {
  const t = useTranslations("Game.board");
  const format = useMessageFormatter();
  const opponents = view.players.filter((player) => player.id !== view.youId);
  const wide = useIsWide();
  const dealing = dealTotals !== undefined;

  if (desktop) {
    return (
      <section
        aria-label={t("opponents")}
        className="flex w-full items-start justify-between gap-2 lg:gap-3 xl:gap-4"
      >
        {opponents.map((player) => {
          const disconnected =
            !player.connected && player.disconnectedAt !== null;
          const cardCount = displayedCounts?.[player.id] ?? player.cardCount;
          const heldCount = Math.max(0, player.cardCount - cardCount);
          const statusPlayer =
            cardCount === player.cardCount
              ? player
              : { ...player, cardCount };
          return (
            <div
              key={player.id}
              data-seat-player={player.id}
              className={cn(
                "relative min-w-0 flex-1 rounded-panel bg-raised p-2.5 xl:p-3",
                player.id === view.turnPlayerId &&
                  !revealing &&
                  "ring-2 ring-oranje",
                disconnected && "opacity-60",
              )}
            >
              {player.id === view.turnPlayerId && revealing ? (
                <span
                  aria-hidden="true"
                  data-seat-ring
                  className="pointer-events-none absolute inset-0 rounded-panel ring-2 ring-oranje animate-deal-reveal motion-reduce:animate-none"
                />
              ) : null}
              <SeatPill
                view={view}
                player={statusPlayer}
                now={now}
                dealing={dealing}
              />
              <div className="mt-2">
                {pickingQueenTargets ? (
                  <OpponentPickGrid
                    playerId={player.id}
                    cardCount={cardCount}
                    pickedIndices={queenPicks
                      .filter((pick) => pick.playerId === player.id)
                      .map((pick) => pick.cardIndex)}
                    peekIndices={peekSlotsFor(view, player.id)}
                    disabled={disconnected}
                    onPick={(index) => onPickOpponent(player.id, index)}
                  />
                ) : (
                  <OpponentFan
                    playerId={player.id}
                    cardCount={cardCount}
                    heldCount={heldCount}
                    peekIndices={peekSlotsFor(view, player.id)}
                    perRow={wide ? 7 : 5}
                    dealTotal={dealTotals?.[player.id]}
                  />
                )}
              </div>
            </div>
          );
        })}
      </section>
    );
  }

  return (
    <section aria-label={t("opponents")} className="flex flex-col gap-1.5">
      <div
        className="grid gap-1.5"
        style={{
          gridTemplateColumns: `repeat(${Math.max(1, opponents.length)}, minmax(0, 1fr))`,
        }}
      >
        {opponents.map((player) => {
          const disconnected =
            !player.connected && player.disconnectedAt !== null;
          const peeking = peekBadgeFor(view, player.id);
          const peekLabel = peeking ? format(peeking) : null;
          const cardCount = displayedCounts?.[player.id] ?? player.cardCount;
          const statusPlayer =
            cardCount === player.cardCount
              ? player
              : { ...player, cardCount };
          return (
            <div
              key={player.id}
              data-seat-player={player.id}
              className={cn(
                "relative flex min-w-0 flex-col items-center rounded-panel bg-raised px-1 text-center",
                compact ? "py-1" : "py-1.5",
                player.id === view.turnPlayerId &&
                  !revealing &&
                  "ring-2 ring-oranje",
                disconnected && "opacity-50",
              )}
            >
              {player.id === view.turnPlayerId && revealing ? (
                <span
                  aria-hidden="true"
                  data-seat-ring
                  className="pointer-events-none absolute inset-0 rounded-panel ring-2 ring-oranje animate-deal-reveal motion-reduce:animate-none"
                />
              ) : null}
              <Avatar
                name={player.name}
                size={compact ? 28 : 36}
                offline={!player.connected}
              />
              <p className="mt-1 w-full truncate text-caption font-medium text-tile">
                {player.name}
              </p>
              {peekLabel ? (
                <p className="flex w-full items-center justify-center gap-1 text-[10px] leading-4 text-glaze">
                  <EyeIcon />
                  <span className="truncate">{peekLabel}</span>
                </p>
              ) : (
                <p
                  key={dealing ? `count-${cardCount}` : "status"}
                  className={cn(
                    "w-full truncate text-[10px] leading-4",
                    player.id === view.turnPlayerId
                      ? "text-oranje"
                      : "text-glaze",
                    dealing && "animate-pile-pop motion-reduce:animate-none",
                  )}
                >
                  {format(seatStatus(view, statusPlayer, now))}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {pickingQueenTargets ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {opponents.map((player) => {
            const disconnected =
              !player.connected && player.disconnectedAt !== null;
            return (
              <div
                key={`grid-${player.id}`}
                className="min-w-max rounded-panel bg-raised p-3"
              >
                <p className="mb-2 text-caption text-glaze">
                  {format({ key: "Game.board.pickCard", values: { name: player.name } })}
                </p>
                <OpponentPickGrid
                  playerId={player.id}
                  cardCount={displayedCounts?.[player.id] ?? player.cardCount}
                  pickedIndices={queenPicks
                    .filter((pick) => pick.playerId === player.id)
                    .map((pick) => pick.cardIndex)}
                  peekIndices={peekSlotsFor(view, player.id)}
                  disabled={disconnected}
                  onPick={(index) => onPickOpponent(player.id, index)}
                />
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

function EyeIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-3 w-3 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
      <circle cx="12" cy="12" r="2.5" />
    </svg>
  );
}

function SeatPill({
  view,
  player,
  now,
  dealing,
}: {
  view: GameView;
  player: GameView["players"][number];
  now: number;
  dealing: boolean;
}) {
  const format = useMessageFormatter();
  const peeking = peekBadgeFor(view, player.id);
  const peekLabel = peeking ? format(peeking) : null;
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Avatar name={player.name} size={36} offline={!player.connected} />
      <div className="min-w-0">
        <p className="truncate text-label font-medium text-tile">{player.name}</p>
        {peekLabel ? (
          <p className="flex items-center gap-1 truncate text-caption text-glaze">
            <EyeIcon />
            <span className="truncate">{peekLabel}</span>
          </p>
        ) : (
          <p
            key={dealing ? `count-${player.cardCount}` : "status"}
            className={cn(
              "truncate text-caption",
              player.id === view.turnPlayerId ? "text-oranje" : "text-glaze",
              dealing && "animate-pile-pop motion-reduce:animate-none",
            )}
          >
            {format(seatStatus(view, player, now))}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * A compact fan of face-down S-card backs, grouped into fixed rows with an
 * overlap so even 20+ penalty cards stay in a shallow table-top footprint.
 */
function opponentFanRows(total: number, perRow: number): { start: number; count: number }[] {
  const rows: { start: number; count: number }[] = [];
  for (let start = 0; start < total; start += perRow) {
    rows.push({ start, count: Math.min(perRow, total - start) });
  }
  return rows;
}

function OpponentFan({
  playerId,
  cardCount,
  heldCount = 0,
  peekIndices,
  perRow,
  dealTotal,
}: {
  playerId: string;
  cardCount: number;
  /** Penalty increases withheld from the fan until their flights land. */
  heldCount?: number;
  peekIndices: Set<number>;
  perRow: number;
  /** During the intro deal: planned total so undealt slots show outlines. */
  dealTotal?: number;
}) {
  const format = useMessageFormatter();
  const totalCount = dealTotal ?? cardCount;
  const showProbe = dealTotal === undefined && heldCount > 0;
  if (totalCount <= 0 && !showProbe) {
    return (
      <p className="text-caption text-glaze">{format({ key: "Game.board.noCards" })}</p>
    );
  }
  const rows = opponentFanRows(totalCount, perRow);
  const overlapped = perRow >= 7 ? -26 : -22;

  return (
    <div className="relative">
      {totalCount > 0 ? (
        <div
          role="img"
          aria-label={format({ key: "Game.board.faceDownCount", values: { count: cardCount } })}
          className="flex flex-col gap-1"
        >
          {rows.map((row) => (
            <div key={row.start} className="flex">
              {Array.from({ length: row.count }, (_, offset) => {
                const index = row.start + offset;
                const rendered = index < cardCount;
                const peeked = rendered && peekIndices.has(index);
                return (
                  <div
                    key={index}
                    aria-hidden="true"
                    data-card-player={playerId}
                    data-card-index={index}
                    style={{ marginLeft: offset === 0 ? 0 : overlapped }}
                    className={cn(
                      "relative shrink-0 rounded-card",
                      peeked &&
                        "z-10 animate-pulse ring-2 ring-glaze motion-reduce:animate-none",
                    )}
                  >
                    {rendered ? (
                      /* Opponent cards are count-only in GameView: a synthetic
                         slot id is enough (and reveals nothing) until a public
                         event promotes the card to a flight. */
                      <Card
                        cardId={`opp:${playerId}:${index}`}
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
          ))}
        </div>
      ) : (
        <p className="text-caption text-glaze">
          {format({ key: "Game.board.noCards" })}
        </p>
      )}
      {/* Invisible future-fan mirrors: one per withheld penalty card so the
          oldest incoming flight lands in its own future slot without the
          visible fan growing/reflowing before landing. */}
      {showProbe
        ? Array.from({ length: heldCount }, (_, offset) => {
            const probeTotal = cardCount + offset + 1;
            const targetIndex = probeTotal - 1;
            const probeRows = opponentFanRows(probeTotal, perRow);
            return (
              <div
                key={`landing-probe-${offset}`}
                aria-hidden="true"
                className="pointer-events-none invisible absolute inset-x-0 top-0 flex flex-col gap-1"
              >
                {probeRows.map((row) => (
                  <div key={row.start} className="flex">
                    {Array.from({ length: row.count }, (_, cellOffset) => {
                      const index = row.start + cellOffset;
                      return (
                        <div
                          key={index}
                          className="shrink-0"
                          style={{
                            marginLeft: cellOffset === 0 ? 0 : overlapped,
                            width: 44,
                            height: 62,
                          }}
                          {...(index === targetIndex
                            ? {
                                "data-card-landing-player": playerId,
                                "data-card-landing-index": index,
                              }
                            : {})}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            );
          })
        : null}
    </div>
  );
}

/**
 * Full ≥44×44 tap targets for picking any opponent card during a queen
 * swap. Every card stays selectable until two are picked; clicking a picked
 * card unpicks it (parent validation handles the same-slot rule).
 */
function OpponentPickGrid({
  playerId,
  cardCount,
  pickedIndices,
  peekIndices,
  disabled,
  onPick,
}: {
  playerId: string;
  cardCount: number;
  pickedIndices: number[];
  peekIndices: Set<number>;
  disabled: boolean;
  onPick: (index: number) => void;
}) {
  const t = useTranslations("Game.board");
  const format = useMessageFormatter();
  if (cardCount <= 0) {
    return (
      <p className="text-caption text-glaze">{format({ key: "Game.board.noCards" })}</p>
    );
  }
  const columns = Math.min(4, cardCount);
  return (
    <div
      className="grid max-h-[min(220px,30dvh)] gap-1 overflow-y-auto pr-1"
      style={{ gridTemplateColumns: `repeat(${columns}, 44px)` }}
      aria-label={format({ key: "Game.board.pickForSwap", values: { count: cardCount } })}
    >
      {Array.from({ length: cardCount }, (_, index) => {
        const isPicked = pickedIndices.includes(index);
        const isPeeked = peekIndices.has(index);
        return (
          <button
            key={index}
            type="button"
            data-card-player={playerId}
            data-card-index={index}
            onClick={() => onPick(index)}
            disabled={disabled}
            aria-pressed={isPicked}
            aria-label={format({
              key: "Game.board.pickCardAria",
              values: { action: isPicked ? t("unpick") : t("pick"), index: index + 1 },
            })}
            className={cn(
              "h-[62px] w-11 shrink-0 rounded-card outline-none transition-[box-shadow,filter] motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-oranje focus-visible:ring-offset-2 focus-visible:ring-offset-raised disabled:opacity-40",
              isPicked
                ? "ring-2 ring-oranje ring-offset-2 ring-offset-raised"
                : "hover:brightness-110",
              isPeeked && "animate-pulse ring-2 ring-glaze motion-reduce:animate-none",
            )}
          >
            <Card cardId={`opp:${playerId}:${index}`} face={null} width={44} />
          </button>
        );
      })}
    </div>
  );
}
