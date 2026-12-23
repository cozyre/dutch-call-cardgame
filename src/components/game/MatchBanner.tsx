"use client";

import { cn } from "@/lib/format";
import { useTranslations } from "next-intl";
import { messageId } from "@/i18n/messages";
import { useLiveText } from "@/i18n/use-live-text";
import { useMessageFormatter } from "@/i18n/use-message";
import {
  formatClock,
  matchBannerBody,
  matchProgress,
} from "./game-ui";
import type { GameView, Rank } from "@/game/types";
import { ChipButton } from "./ChipButton";

type MatchFeedback = "none" | "wrong" | "correct";

interface MatchBannerProps {
  view: GameView;
  now: number;
  /** The player who opened the window with their discard. */
  discardedBy: string;
  discardedRank: Rank;
  /** Derived from the viewer's private myMatch.last (never local flags). */
  feedback: MatchFeedback;
  /** Busy (pending action or card animation) — hold "No match" until it clears. */
  pending?: boolean;
  /** Records the viewer's irreversible "I'm done matching". */
  onFinishMatching: () => void;
}

/**
 * The compact match strip: the rank everyone is matching, the countdown, the
 * "n/m done" progress, the viewer's private feedback, and the No match chip.
 * The danger/success variants never name a wrong-burned card (plan §14).
 */
export function MatchBanner({
  view,
  now,
  discardedBy,
  discardedRank,
  feedback,
  pending = false,
  onFinishMatching,
}: MatchBannerProps) {
  const t = useTranslations("Game.match");
  const format = useMessageFormatter();
  const deadline = view.matchWindow?.deadlineAt ?? null;
  const clock = deadline !== null ? formatClock(deadline - now) : null;
  const progressMessage = matchProgress(view);
  const bodyMessage = matchBannerBody(view, discardedBy, discardedRank);
  const progress = progressMessage ? format(progressMessage) : null;
  const body = format(bodyMessage);
  const liveProgress = useLiveText(
    progressMessage ? messageId(progressMessage) : "match-progress:none",
    progress ?? "",
  );
  const liveBody = useLiveText(messageId(bodyMessage), body);

  return (
    <section
      className={cn(
        "mx-auto w-full max-w-[720px] rounded-panel border bg-raised px-3 py-2 md:px-4",
        feedback === "wrong" && "border-danger",
        feedback === "correct" && "border-success/60",
        feedback === "none" && "border-glaze/20",
      )}
    >
      <div className="flex items-center gap-2">
        <h2 className="shrink-0 text-label font-semibold text-tile md:text-h2">
          {format({ key: "Game.match.heading", values: { rank: discardedRank } })}
        </h2>
        <span
          aria-label={format({
            key: "Game.match.timerLabel",
            values: { clock: clock ?? "0:00" },
          })}
          className="inline-flex h-8 shrink-0 items-center rounded-pill border-2 border-oranje px-2.5 text-caption font-semibold text-tile"
        >
          {clock ?? "0:00"}
        </span>
        {progress ? (
          <p className="min-w-0 flex-1 truncate text-caption text-glaze">
            {progress}
          </p>
        ) : (
          <span className="min-w-0 flex-1" />
        )}
        {view.canFinishMatching ? (
          <ChipButton
            variant="secondary"
            onClick={onFinishMatching}
            disabled={pending}
            className="px-3"
            aria-label={t("noMatchAria")}
          >
            {t("noMatch")}
          </ChipButton>
        ) : (
          <span className="inline-flex min-h-11 shrink-0 items-center px-2 text-caption font-semibold text-glaze">
            {t("done")}
          </span>
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {liveProgress}
      </p>
      <p className="sr-only" aria-live="polite">
        {liveBody}
      </p>
      <p
        className={cn(
          "mt-1 text-caption leading-4 text-glaze md:text-label md:leading-5",
          feedback === "wrong" && "font-semibold text-danger",
          feedback === "correct" && "font-semibold text-success",
        )}
      >
        {body}
      </p>
    </section>
  );
}
