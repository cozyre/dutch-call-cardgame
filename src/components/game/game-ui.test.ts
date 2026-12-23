import { describe, expect, it } from "vitest";
import { createTranslator } from "next-intl";
import en from "../../../messages/en.json";
import { projectView } from "@/game/view";
import {
  LOCAL_SELF_NAME,
  UNKNOWN_NAME,
  messageId,
  type UiMessage,
} from "@/i18n/messages";
import {
  boardHeadline,
  canPickQueenTarget,
  compactMobileOwnGridSpec,
  describeGameEvent,
  desktopOwnGridSpec,
  eventTone,
  formatClock,
  gridColumns,
  isRevealDisplayed,
  isSameSlot,
  matchBannerBody,
  matchFeedbackFor,
  matchProgress,
  mergeToast,
  mobileOwnGridSpec,
  opponentGridSpec,
  ownCardsHint,
  tableAnnouncementFor,
  peekBadgeFor,
  peekSlotsFor,
  queenSwapCopy,
  revealFaceHidesAt,
  seatStatus,
  statusCopy,
  wrongBurnCopy,
  type ToastItem,
} from "./game-ui";
import { card, makeFixture } from "@/game/testkit";
import type { Standing } from "@/game/types";

const START = 1_000;
const translate = createTranslator({ locale: "en", messages: en }) as unknown as (
  key: string,
  values?: Record<string, unknown>,
) => string;
const list = new Intl.ListFormat("en", { type: "conjunction" });

/** Mirrors `useMessageFormatter` at render time for readable assertions. */
function format(message: UiMessage): string {
  const values: Record<string, unknown> = {};
  if (message.values !== undefined) {
    for (const [name, raw] of Object.entries(message.values)) {
      if (name === "rank" && typeof raw === "string") {
        values[name] = translate(`Cards.ranks.${raw}`);
      } else if (name === "suit" && typeof raw === "string") {
        values[name] = translate(`Cards.suits.${raw}`);
      } else if (name === "names" && Array.isArray(raw)) {
        values[name] = list.format(
          raw.map((entry) =>
            entry === LOCAL_SELF_NAME
              ? translate("Common.you")
              : entry === UNKNOWN_NAME
                ? translate("Common.someone")
                : String(entry),
          ),
        );
      } else if (raw === LOCAL_SELF_NAME) {
        values[name] = translate("Common.you");
      } else if (raw === UNKNOWN_NAME) {
        values[name] = translate("Common.someone");
      } else {
        values[name] = raw;
      }
    }
  }
  return translate(message.key, values);
}

function viewFor(setup: {
  step?: Parameters<typeof makeFixture>[0]["step"];
  grids?: Parameters<typeof makeFixture>[0]["grids"];
  matchDoneBy?: string[];
  matchAttempts?: Parameters<typeof makeFixture>[0]["matchAttempts"];
  gridVersions?: number[];
  reveals?: Parameters<typeof makeFixture>[0]["reveals"];
  disconnected?: boolean;
  turnIndex?: number;
}) {
  const state = makeFixture({
    grids: setup.grids ?? [[card("5", "S"), card("6", "H")], [card("7", "D"), card("8", "C")], [card("9", "S")]],
    step: setup.step ?? { kind: "turnStart" },
    turnIndex: setup.turnIndex ?? 0,
    matchDoneBy: setup.matchDoneBy ?? [],
    matchAttempts: setup.matchAttempts ?? [],
    gridVersions: setup.gridVersions ?? [],
    reveals: setup.reveals ?? [],
  });
  if (setup.disconnected) {
    state.players[1].connected = false;
    state.players[1].disconnectedAt = START - 18_000;
  }
  return projectView(state, "p0", START);
}

describe("formatClock", () => {
  it("formats m:ss", () => {
    expect(formatClock(24_000)).toBe("0:24");
    expect(formatClock(60_000)).toBe("1:00");
    expect(formatClock(61_500)).toBe("1:02");
  });

  it("rounds up so a running countdown never shows 0:00 early", () => {
    expect(formatClock(1)).toBe("0:01");
    expect(formatClock(23_001)).toBe("0:24");
  });

  it("clamps to zero — never a negative clock", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(-4_000)).toBe("0:00");
  });
});

describe("grid layout", () => {
  it("keeps columns within 4 rows × 5 columns", () => {
    for (let count = 1; count <= 20; count++) {
      const columns = gridColumns(count);
      const rows = Math.ceil(count / columns);
      expect(columns).toBeLessThanOrEqual(5);
      expect(rows).toBeLessThanOrEqual(4);
      expect(columns * rows).toBeGreaterThanOrEqual(count);
    }
  });

  it("mobile: L/M/S steps keep the grid inside 4 rows × 5 columns", () => {
    expect(mobileOwnGridSpec(6)).toEqual({ size: "L", columns: 3 });
    expect(mobileOwnGridSpec(7)).toEqual({ size: "M", columns: 4 });
    expect(compactMobileOwnGridSpec(6)).toEqual({ size: "M", columns: 3 });
    expect(compactMobileOwnGridSpec(7)).toEqual({ size: "S", columns: 5 });
    expect(compactMobileOwnGridSpec(20)).toEqual({ size: "S", columns: 5 });
    expect(mobileOwnGridSpec(9)).toEqual({ size: "M", columns: 4 });
    expect(mobileOwnGridSpec(12)).toEqual({ size: "M", columns: 4 });
    expect(mobileOwnGridSpec(13)).toEqual({ size: "S", columns: 5 });
    expect(mobileOwnGridSpec(20)).toEqual({ size: "S", columns: 5 });
  });

  it("desktop: the player's grid is a row of L cards", () => {
    expect(desktopOwnGridSpec(6)).toEqual({ size: "L", columns: 6 });
    expect(desktopOwnGridSpec(1)).toEqual({ size: "L", columns: 1 });
    expect(desktopOwnGridSpec(12)).toEqual({ size: "L", columns: 6 });
  });

  it("opponents use S cards", () => {
    expect(opponentGridSpec(6)).toEqual({ size: "S", columns: 3 });
    expect(opponentGridSpec(9)).toEqual({ size: "S", columns: 3 });
  });
});

describe("card names", () => {
  it("keeps raw rank/suit values in descriptors and localizes at render", () => {
    const summary = {
      key: "Game.drawn.summary",
      values: { rank: "A", suit: "S", value: 1 },
    } as const;
    expect(summary.values).toEqual({ rank: "A", suit: "S", value: 1 });
    expect(format(summary)).toBe("Ace of spades, 1 point");
    expect(
      format({
        key: "Cards.faceLabel",
        values: { rank: "9", suit: "H" },
      }),
    ).toBe("9 of hearts");
    expect(
      format({
        key: "Game.drawn.summary",
        values: { rank: "4", suit: "H", value: 4 },
      }),
    ).toBe("4 of hearts, 4 points");
    expect(
      format({
        key: "Game.drawn.summary",
        values: { rank: "10", suit: "H", value: 10 },
      }),
    ).toBe("10 of hearts, 10 points");
  });
});

describe("queen target validation", () => {
  const a = { playerId: "p0", cardIndex: 0 };

  it("accepts any two distinct slots, including two slots of one grid", () => {
    expect(canPickQueenTarget(null, a)).toBe(true);
    expect(canPickQueenTarget(a, { playerId: "p0", cardIndex: 1 })).toBe(true);
    expect(canPickQueenTarget(a, { playerId: "p1", cardIndex: 0 })).toBe(true);
  });

  it("rejects the same slot twice", () => {
    expect(canPickQueenTarget(a, a)).toBe(false);
    expect(isSameSlot(a, { playerId: "p0", cardIndex: 0 })).toBe(true);
    expect(isSameSlot(a, { playerId: "p1", cardIndex: 0 })).toBe(false);
  });
});

describe("seat status copy", () => {
  it("counts cards", () => {
    const view = viewFor({});
    expect(format(seatStatus(view, view.players[1], START + 1_000))).toBe("2 cards");
  });

  it("counts a single card", () => {
    const view = viewFor({ grids: [[card("5", "S")], [card("6", "H")], [card("9", "S")]] });
    expect(format(seatStatus(view, view.players[2], START))).toBe("1 card");
  });

  it("shows the active player's countdown", () => {
    const state = makeFixture({
      grids: [[card("5", "S")], [card("6", "H")], [card("9", "S")]],
      step: { kind: "awaitChoice", drawn: card("7", "D"), deadlineAt: START + 24_000, selectedIndex: null },
    });
    const view = projectView(state, "p0", START);
    expect(format(seatStatus(view, view.players[0], START))).toBe("Their turn · 0:24");
  });

  it("shows the reconnect countdown against the 60 s grace window", () => {
    const view = viewFor({ disconnected: true });
    expect(format(seatStatus(view, view.players[1], START))).toBe("Reconnecting 0:42");
    expect(format(seatStatus(view, view.players[1], START + 18_000))).toBe("Reconnecting 0:24");
    // the countdown never goes negative
    expect(format(seatStatus(view, view.players[1], START + 999_000))).toBe("Reconnecting 0:00");
  });
});

describe("headline copy", () => {
  it("marks my turn", () => {
    expect(format(boardHeadline(viewFor({})))).toBe("Your turn");
  });

  it("names the choosing player", () => {
    const state = makeFixture({
      grids: [[card("5", "S")], [card("6", "H")], [card("9", "S")]],
      step: { kind: "awaitChoice", drawn: card("7", "D"), deadlineAt: START + 30_000, selectedIndex: null },
      turnIndex: 1,
    });
    expect(format(boardHeadline(projectView(state, "p0", START)))).toBe("Player 2 is choosing");
  });

  it("labels the match window", () => {
    expect(format(boardHeadline(viewFor({ step: { kind: "matchWindow", rank: "4", deadlineAt: START + 30_000 } })))).toBe(
      "Match window",
    );
  });
});

describe("event copy", () => {
  const players = viewFor({}).players;

  it("names the rank of a correct burn", () => {
    expect(
      format(
        describeGameEvent(
          { type: "burned", playerId: "p1", rank: "5", correct: true, cardIndex: 0, penalty: false },
          { players },
        )!,
      ),
    ).toBe("Player 2 matched a 5 and discarded it");
  });

  it("never names the rank of a wrong burn", () => {
    const descriptor = describeGameEvent(
      { type: "burned", playerId: "p1", rank: null, correct: false, cardIndex: 0, penalty: true },
      { players },
    )!;
    const copy = format(descriptor);
    expect(copy).toBe("Player 2 burned the wrong card");
    expect(copy).not.toContain("5");
  });

  it("describes discards and draws", () => {
    expect(format(describeGameEvent({ type: "cardDiscarded", playerId: "p0", rank: "5", suit: "S", cardIndex: null }, { players })!)).toBe(
      "Player 1 discarded a 5",
    );
    expect(format(describeGameEvent({ type: "cardDrawn", playerId: "p0" }, { players })!)).toBe("Player 1 drew a card");
    expect(format(describeGameEvent({ type: "dutchCalled", playerId: "p0" }, { players })!)).toBe("Player 1 called Dutch");
    expect(format(describeGameEvent({ type: "queenSwapped", a: { playerId: "p0", cardIndex: 0 }, b: { playerId: "p1", cardIndex: 0 } }, { players })!)).toBe(
      "Player 1 swapped two cards",
    );
  });

  it("returns null for silent events", () => {
    expect(describeGameEvent({ type: "turnPassed", playerId: "p0" }, { players })).toBeNull();
  });
});

describe("match banner copy", () => {
  it("addresses the active player", () => {
    const view = viewFor({ step: { kind: "matchWindow", rank: "7", deadlineAt: START + 30_000 } });
    expect(format(matchBannerBody(view, "Player 1", "7"))).toBe(
      "You discarded a 7. Tap a matching card to burn it, or choose No match.",
    );
  });

  it("addresses everyone else", () => {
    const view = viewFor({ step: { kind: "matchWindow", rank: "7", deadlineAt: START + 30_000 }, turnIndex: 1 });
    expect(format(matchBannerBody(view, "Player 2", "7"))).toBe(
      "Player 2 discarded a 7. Burn a matching card, or choose No match.",
    );
  });
});

describe("match window progress", () => {
  const windowView = () =>
    viewFor({
      step: { kind: "matchWindow", rank: "7", deadlineAt: START + 20_000 },
      matchDoneBy: ["p1"],
      matchAttempts: [
        { playerId: "p0", cardIndex: 0, correct: true, penalty: false },
      ],
    });

  it("counts every finished player and names who is still pending on desktop", () => {
    expect(format(matchProgress(windowView())!)).toBe("1/3 done");
    expect(format(matchProgress(windowView(), true)!)).toBe(
      "1/3 done · waiting for Player 1 and Player 3",
    );
  });

  it("reports done and pending from matchDoneBy", () => {
    expect(windowView().matchWindow?.done).toEqual(["p1"]);
    expect(windowView().matchWindow?.pending).toEqual(["p0", "p2"]);
  });

  it("reports the viewer's private attempt counts from myMatch", () => {
    expect(windowView().myMatch).toEqual({
      done: false,
      attempts: 1,
      correct: 1,
      wrong: 0,
      penalties: 0,
      last: "correct",
    });
  });

  it("is null outside a window", () => {
    expect(matchProgress(viewFor({}))).toBeNull();
  });
});

describe("peek visibility", () => {
  const peeking = () =>
    viewFor({
      reveals: [
        {
          playerId: "p0",
          cardIndex: 1,
          cardId: "d0-H-6",
          until: START + 8_000,
          kind: "jack",
        },
        {
          playerId: "p1",
          cardIndex: 0,
          cardId: "d0-D-7",
          until: START + 8_000,
          kind: "jack",
        },
      ],
    });

  it("marks the slot the peeker is looking at", () => {
    expect([...peekSlotsFor(peeking(), "p1")]).toEqual([0]);
    expect([...peekSlotsFor(peeking(), "p0")]).toEqual([1]);
  });

  it("labels the seat with the card number, never its value", () => {
    expect(format(peekBadgeFor(peeking(), "p1")!)).toBe("peeking card 1");
    expect(peekBadgeFor(peeking(), "p2")).toBeNull();
  });
});

describe("wrong burn copy", () => {
  it("matches the design sentence and never includes a rank", () => {
    expect(format(wrongBurnCopy())).toBe("Wrong guess — tap another card to try again");
  });
});

describe("reveal display window", () => {
  const until = START + 8_000; // the server's REVEAL_MS window (plan A5)

  it("shows the face for roughly the first 3 s of the window", () => {
    expect(isRevealDisplayed(until, START)).toBe(true);
    expect(isRevealDisplayed(until, START + 2_999)).toBe(true);
    expect(isRevealDisplayed(until, START + 3_001)).toBe(false);
  });

  it("reports when the face re-hides (used to delay a penalty drop)", () => {
    expect(revealFaceHidesAt(until)).toBe(START + 3_000);
  });

  it("never displays the face past the server window", () => {
    expect(isRevealDisplayed(until, until - 1)).toBe(false);
    expect(isRevealDisplayed(until, until)).toBe(false);
    expect(isRevealDisplayed(until, until + 10_000)).toBe(false);
  });
});

describe("Phase 7 repeat-match copy and helpers", () => {
  const windowView = (attempts: Parameters<typeof viewFor>[0]["matchAttempts"], doneBy: string[] = ["p1", "p2"]) =>
    viewFor({
      step: { kind: "matchWindow", rank: "7", deadlineAt: START + 20_000 },
      matchDoneBy: doneBy,
      matchAttempts: attempts,
    });

  it("renders 2/4 done and names the waiting players only in detailed mode", () => {
    const state = makeFixture({
      grids: [
        [card("5", "S")],
        [card("6", "H")],
        [card("7", "D")],
        [card("8", "C")],
      ],
      step: { kind: "matchWindow", rank: "4", deadlineAt: START + 20_000 },
      matchDoneBy: ["p1", "p2"],
    });
    const view = projectView(state, "p0", START);
    expect(format(matchProgress(view)!)).toBe("2/4 done");
    expect(format(matchProgress(view, true)!)).toBe(
      "2/4 done · waiting for Player 1 and Player 4",
    );
  });

  it("describes done, wrong, correct and repeat attempts without naming a wrong card", () => {
    const wrong = windowView([
      { playerId: "p0", cardIndex: 1, correct: false, penalty: true },
    ]);
    expect(format(matchBannerBody(wrong, "Player 1", "7"))).toContain(
      "Wrong guess — tap another card to try again",
    );
    const repeated = windowView([
      { playerId: "p0", cardIndex: 1, correct: false, penalty: true },
      { playerId: "p0", cardIndex: 0, correct: false, penalty: true },
    ]);
    expect(matchFeedbackFor(repeated)).toBe("wrong");
    expect(format(matchBannerBody(repeated, "Player 1", "7"))).not.toContain("5");

    const correct = windowView([
      { playerId: "p0", cardIndex: 0, correct: true, penalty: false },
    ]);
    expect(matchFeedbackFor(correct)).toBe("correct");
    expect(format(matchBannerBody(correct, "Player 1", "7"))).toContain(
      "You matched a 7",
    );

    const done = windowView(
      [{ playerId: "p0", cardIndex: 0, correct: true, penalty: false }],
      ["p0", "p1", "p2"],
    );
    expect(matchFeedbackFor(done)).toBe("none");
    expect(format(matchBannerBody(done, "Player 1", "7"))).toContain("No match for you");
  });

  it("clears feedback on the next attempt and derives it from myMatch.last", () => {
    const cleared = windowView([]);
    expect(matchFeedbackFor(cleared)).toBe("none");
    expect(matchFeedbackFor(viewFor({}))).toBe("none");
  });

  it("describes matchDone, window close, Jack discards and wrong burns", () => {
    const { players } = viewFor({});
    expect(
      format(
        describeGameEvent(
          { type: "matchDone", playerId: "p1", reason: "player" },
          { players },
        )!,
      ),
    ).toBe("Player 2 finished matching");
    expect(
      format(
        describeGameEvent(
          { type: "matchDone", playerId: "p1", reason: "system" },
          { players },
        )!,
      ),
    ).toBe("Player 2 is out for this match window");
    expect(
      describeGameEvent(
        { type: "matchWindowClosed", reason: "allDone" },
        { players },
      ),
    ).toBeNull();
    expect(
      format(
        describeGameEvent(
          { type: "cardDiscarded", playerId: "p0", rank: "J", suit: "S", cardIndex: 0 },
          { players },
        )!,
      ),
    ).toContain("everyone can peek when the window closes");
    expect(
      format(
        describeGameEvent(
          {
            type: "burned",
            playerId: "p1",
            rank: null,
            correct: false,
            cardIndex: 0,
            penalty: true,
          },
          { players },
        )!,
      ),
    ).toBe("Player 2 burned the wrong card");
  });

  it("handles grids beyond the 20-card deal cap", () => {
    expect(mobileOwnGridSpec(21)).toEqual({ size: "S", columns: 5 });
    expect(compactMobileOwnGridSpec(21)).toEqual({ size: "S", columns: 5 });
    expect(desktopOwnGridSpec(21)).toEqual({ size: "L", columns: 6 });
  });

  it("summarises the drawn card and the own-cards hint per interaction state", () => {
    const wrong = windowView([
      { playerId: "p0", cardIndex: 0, correct: false, penalty: true },
    ]);
    expect(format(ownCardsHint(wrong, true, false)!)).toContain("tap another card");
    const correct = windowView([
      { playerId: "p0", cardIndex: 0, correct: true, penalty: false },
    ]);
    expect(format(ownCardsHint(correct, true, false)!)).toContain("No match");
    const done = windowView([], ["p0", "p1", "p2"]);
    expect(format(ownCardsHint(done, true, false)!)).toBe("No match — waiting for the others");

    const choice = viewFor({
      step: {
        kind: "awaitChoice",
        drawn: card("9", "C"),
        deadlineAt: START + 30_000,
        selectedIndex: 1,
      } as never,
    });
    expect(format(ownCardsHint(choice, true, false)!)).toContain("Card selected");
    expect(format(statusCopy(choice, [])!)).toContain("Card selected");
  });

  it("keeps status and queen-swap copy state-driven", () => {
    const queen = viewFor({
      step: { kind: "awaitQueenSwap", deadlineAt: START + 30_000, resolverId: "p0" },
      turnIndex: 0,
    });
    expect(format(queenSwapCopy(queen, [])!)).toContain("Pick any two cards");
    expect(
      format(queenSwapCopy(queen, [{ playerId: "p0", cardIndex: 0 }])!),
    ).toBe("Pick the second card.");
    expect(
      format(
        queenSwapCopy(queen, [
          { playerId: "p0", cardIndex: 0 },
          { playerId: "p1", cardIndex: 0 },
        ])!,
      ),
    ).toBe("Both cards picked. Swap them, or skip.");
  });

  it("collapses duplicate toasts inside the dedupe window and caps the stack", () => {
    const base: ToastItem = {
      id: 1,
      message: {
        key: "Game.event.wrongBurn",
        values: { name: "Player 2" },
      },
      tone: "danger",
      count: 1,
      at: START,
    };
    const merged = mergeToast([base], { ...base, id: 2, at: START + 500 });
    expect(merged).toHaveLength(1);
    expect(merged[0].count).toBe(2);
    expect(merged[0].id).toBe(2);
    const later = mergeToast(merged, { ...base, id: 3, at: START + 2_000 });
    expect(later).toHaveLength(2);
    const capped = mergeToast(
      [base, { ...base, id: 2, at: START + 1_500 }],
      {
        ...base,
        id: 3,
        message: { key: "Game.event.gameOver" },
        at: START + 2_500,
      },
      { max: 2 },
    );
    expect(capped).toHaveLength(2);
    expect(capped[1].message).toEqual({ key: "Game.event.gameOver" });
    expect(messageId(base.message)).toBe('Game.event.wrongBurn|{"name":"Player 2"}');
  });

  it("announces game over with the winner, tie or instant win", () => {
    const over = (result: Standing[] | null) => {
      const state = makeFixture({
        grids: [[card("5", "S")], [card("7", "D")], [card("9", "S")]],
        step: { kind: "gameOver" },
        phase: "over",
      });
      state.result = result;
      return projectView(state, "p0", START);
    };
    const standing = (
      name: string,
      total: number,
      isWinner: boolean,
      wonOutright = false,
    ): Standing => ({
      playerId: name,
      name,
      total,
      cardCount: 0,
      grid: [],
      isWinner,
      wonOutright,
    });
    const announcement = (result: Standing[] | null) => {
      const value = tableAnnouncementFor(over(result))!;
      return { title: format(value.title), detail: format(value.detail) };
    };

    expect(
      announcement([standing("Player 2", 2, true), standing("Player 1", 5, false)]),
    ).toEqual({
      title: "Game over!",
      detail: "Player 2 wins — lowest total 2 points.",
    });
    expect(
      announcement([standing("Player 2", 3, true), standing("Player 3", 3, true)]),
    ).toEqual({
      title: "Game over!",
      detail: "Player 2 and Player 3 tie for the win — 3 points.",
    });
    expect(
      announcement([standing("Player 1", 0, true, true)]),
    ).toEqual({
      title: "Game over!",
      detail: "Player 1 emptied their grid — instant win.",
    });
    expect(announcement(null)).toEqual({
      title: "Game over!",
      detail: "Check the final standings.",
    });
  });

  it("announces game start, peeks, turns and swaps", () => {
    const announcement = (view: ReturnType<typeof viewFor>) => {
      const value = tableAnnouncementFor(view);
      return value
        ? { title: format(value.title), detail: format(value.detail) }
        : null;
    };
    expect(
      announcement(
        viewFor({ step: { kind: "setupPeek", deadlineAt: START + 30_000 } }),
      ),
    ).toEqual({ title: "Game on!", detail: "Peek at 1 card — tap one of yours." });
    expect(
      announcement(
        viewFor({
          step: { kind: "matchWindow", rank: "4", deadlineAt: START + 30_000 },
        }),
      ),
    ).toBeNull();
    // The opening turnStart (turnIndex 0 is p0, the viewer).
    expect(
      announcement(viewFor({ step: { kind: "turnStart" } })),
    ).toEqual({
      title: "Player 1’s turn",
      detail: "Tap the draw pile to draw.",
    });
    expect(
      announcement(
        viewFor({
          step: { kind: "turnStart" },
          turnIndex: 1,
        }),
      ),
    ).toEqual({
      title: "Player 2’s turn",
      detail: "Wait for Player 2 to draw.",
    });
    const awaiting = makeFixture({
      grids: [[card("5", "S")], [card("6", "H")]],
      step: { kind: "awaitPeek", deadlineAt: START + 30_000 },
      peekTokens: [1, 0],
    });
    expect(
      announcement(projectView(awaiting, "p0", START)),
    ).toEqual({
      title: "Everyone can peek!",
      detail: "Peek at 1 card — tap one of yours.",
    });
    expect(
      tableAnnouncementFor(
        projectView(
          makeFixture({
            grids: [[card("5", "S")], [card("6", "H")]],
            step: { kind: "awaitPeek", deadlineAt: START + 30_000 },
            peekTokens: [0, 0],
          }),
          "p0",
          START,
        ),
      ),
    ).toBeNull();
  });

  it("triggers the swap announcement for the resolver and onlookers", () => {
    const announcement = (view: ReturnType<typeof viewFor>) => {
      const value = tableAnnouncementFor(view)!;
      return { title: format(value.title), detail: format(value.detail) };
    };
    expect(
      announcement(
        viewFor({
          step: { kind: "awaitQueenSwap", deadlineAt: START + 30_000, resolverId: "p0" },
        }),
      ),
    ).toEqual({ title: "You call swap!", detail: "Pick any two cards on the table." });
    expect(
      announcement(
        viewFor({
          step: { kind: "awaitQueenSwap", deadlineAt: START + 30_000, resolverId: "p1" },
        }),
      ),
    ).toEqual({
      title: "Player 2 calls swap!",
      detail: "Player 2 can swap any two cards.",
    });
  });

  it("names the number of peek cards when several Jacks were discarded", () => {
    const manyPeeks = makeFixture({
      grids: [[card("5", "S"), card("6", "H"), card("9", "C")], [card("7", "D")]],
      step: { kind: "awaitPeek", deadlineAt: START + 30_000 },
      peekTokens: [3, 0],
    });
    const value = tableAnnouncementFor(projectView(manyPeeks, "p0", START))!;
    expect({ title: format(value.title), detail: format(value.detail) }).toEqual({
      title: "Everyone can peek!",
      detail: "Peek at 3 cards — tap each one.",
    });
  });

  it("tones a correct burn as success and everything else as neutral", () => {
    expect(
      eventTone({
        type: "burned",
        playerId: "p0",
        rank: "7",
        correct: true,
        cardIndex: 0,
        penalty: false,
      }),
    ).toBe("success");
    expect(eventTone({ type: "turnPassed", playerId: "p0" })).toBe("neutral");
  });
});
