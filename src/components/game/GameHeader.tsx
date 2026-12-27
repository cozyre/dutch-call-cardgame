"use client";

import type { ReactNode } from "react";
import { AudioControls } from "@/components/audio/AudioControls";
import { HowToPlayButton } from "@/components/help/HowToPlayButton";
import { cn } from "@/lib/format";
import { useMessageFormatter } from "@/i18n/use-message";
import { boardHeadline, secondsLeft } from "./game-ui";
import type { GameView } from "@/game/types";

interface GameHeaderProps {
  view: GameView;
  /** Offset-corrected display clock. */
  now: number;
  /** The shared GameMenu trigger (room info, help, activity, leave). */
  menu: ReactNode;
  /**
   * Focus mode (Phase 8): the turn timer stays bright above the dim/blur
   * scrim while the rest of the header is dimmed and made inert.
   */
  focusMode?: boolean;
  /** Game-start deal: hide the timer and turn indicator, show "Dealing…". */
  dealing?: boolean;
  /** Post-deal fade-in for the timer / headline. */
  revealing?: boolean;
}

/**
 * The compact table header, on mobile and desktop alike: the menu button on
 * the left and the server deadline centered in the bar as a large
 * seconds-only countdown (flashing red for the last 5 s), with the step
 * headline as a small caption underneath. When no deadline is live the
 * headline sits centered on its own. Secondary information (room code,
 * settings, help, activity, leave) lives in the menu.
 */
export function GameHeader({
  view,
  now,
  menu,
  focusMode = false,
  dealing = false,
  revealing = false,
}: GameHeaderProps) {
  const format = useMessageFormatter();
  const headline = dealing
    ? format({ key: "Game.headline.dealing" })
    : format(boardHeadline(view));
  const mine = !dealing && view.turnPlayerId === view.youId && view.phase === "playing";
  const seconds =
    !dealing && view.deadlineAt !== null && view.deadlineAt > now
      ? secondsLeft(view.deadlineAt, now)
      : null;
  const urgent = seconds !== null && seconds <= 5;

  return (
    <header
      data-game-header
      className="flex h-14 shrink-0 items-center gap-2 md:h-16"
    >
      <div
        className="order-1 shrink-0"
        inert={focusMode ? true : undefined}
      >
        {menu}
      </div>
      <div
        className={cn(
          "order-2 flex min-w-0 flex-1 justify-center px-1 text-center md:order-3",
          // Raised above the focus scrim (z-30) so the countdown stays clear.
          focusMode && seconds !== null && "relative z-40",
          // Deal finished: the timer / turn indicator fades in after the pause.
          revealing && "animate-deal-reveal motion-reduce:animate-none",
        )}
      >
        {seconds !== null ? (
          <div data-turn-timer className="flex min-w-0 flex-col items-center">
            <span
              aria-label={format({ key: "Game.header.timer", values: { seconds } })}
              className={cn(
                "inline-flex h-9 min-w-12 items-center justify-center rounded-pill border-2 px-3 text-h2 leading-none font-bold tabular-nums md:h-11 md:min-w-14 md:text-h1",
                urgent
                  ? "animate-timer-danger border-danger text-danger motion-reduce:animate-none"
                  : "border-oranje text-tile",
              )}
            >
              {seconds}
            </span>
            <h1
              className={cn(
                "mt-0.5 max-w-[60vw] truncate text-caption md:text-label",
                mine ? "text-oranje" : "text-glaze",
              )}
            >
              {headline}
            </h1>
          </div>
        ) : (
          <h1
            className={cn(
              "truncate text-label font-semibold md:text-h2",
              mine ? "text-oranje" : "text-tile",
            )}
          >
            {headline}
          </h1>
        )}
      </div>
      {/* Mobile: right side of the bar; desktop: right beside the menu circle. */}
      <div
        className="order-3 flex shrink-0 items-center gap-1 md:order-2"
        inert={focusMode ? true : undefined}
      >
        <HowToPlayButton appearance="circle" iconOnly />
        <AudioControls />
      </div>
      <div
        aria-hidden="true"
        className="order-4 hidden shrink-0 md:block md:w-[156px]"
      />
    </header>
  );
}
