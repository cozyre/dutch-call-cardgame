"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/format";
import { boardHeadline } from "./game-ui";
import type { GameView } from "@/game/types";

interface GameHeaderProps {
  view: GameView;
  /** Remaining server-window time, already offset-corrected, or null. */
  clock: string | null;
  /** The shared GameMenu trigger (room info, help, activity, leave). */
  menu: ReactNode;
}

/**
 * The compact table header, on mobile and desktop alike: menu button,
 * step headline, and the countdown pill. Secondary information (room code,
 * settings, help, activity, leave) lives in the menu; the old 360 px desktop
 * sidebar is gone.
 */
export function GameHeader({ view, clock, menu }: GameHeaderProps) {
  const headline = boardHeadline(view);
  const mine = view.turnPlayerId === view.youId && view.phase === "playing";

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 md:h-14">
      <div className="shrink-0">{menu}</div>
      <div className="flex min-w-0 flex-1 justify-center px-1 text-center">
        <h1
          className={cn(
            "truncate text-label font-semibold md:text-h2",
            mine ? "text-oranje" : "text-tile",
          )}
        >
          {headline}
        </h1>
      </div>
      <div className="flex min-w-12 shrink-0 items-center justify-end">
        {clock ? (
          <span
            aria-label={`Time remaining ${clock}`}
            className="inline-flex h-12 min-w-12 items-center justify-center rounded-pill border-2 border-oranje px-2.5 text-label font-semibold text-tile"
          >
            {clock}
          </span>
        ) : (
          <span aria-hidden="true" className="inline-block h-12 min-w-12" />
        )}
      </div>
    </header>
  );
}
