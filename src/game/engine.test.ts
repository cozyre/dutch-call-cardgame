import { describe, expect, it } from "vitest";
import {
  applyTimeout,
  MATCH_WINDOW_MS,
  MAX_PENALTIES_PER_WINDOW,
  pendingInMatchWindow,
  resolveUnavailableInMatchWindow,
} from "./engine";
import { projectView } from "./view";
import type { Action, GameState, PlayerId } from "./types";
import {
  act,
  allIds,
  card,
  countCards,
  expectError,
  expectOk,
  makeFixture,
  makeState,
} from "./testkit";

const START = 1_000;

function startedGame(playerCount = 3, preset: "easy" | "normal" = "easy", seed = 42): GameState {
  const lobby = makeState({ playerCount, preset, seed });
  return expectOk(act(lobby, { type: "startGame" }, "p0", START));
}

/** Grid actions may omit the version token in tests; the state supplies it. */
type TestAction =
  | Exclude<Action, { type: "burn" | "swapDrawn" }>
  | { type: "burn"; cardIndex: number; gridVersion?: number }
  | { type: "swapDrawn"; cardIndex: number; gridVersion?: number };

function versionOf(state: GameState, actor: PlayerId): number {
  return state.players.find((player) => player.id === actor)?.gridVersion ?? 0;
}

function step(state: GameState, action: TestAction, actor: PlayerId, now = START + 1): GameState {
  let filled: Action;
  if (action.type === "burn" || action.type === "swapDrawn") {
    filled = {
      ...action,
      gridVersion: action.gridVersion ?? versionOf(state, actor),
    } as Action;
  } else {
    filled = action as Action;
  }
  return expectOk(act(state, filled, actor, now));
}

function burnAction(state: GameState, actor: PlayerId, cardIndex: number): Action {
  return {
    type: "burn",
    cardIndex,
    gridVersion: versionOf(state, actor),
  };
}

function timeout(state: GameState, now: number): GameState {
  const result = applyTimeout(state, now);
  if (!result) throw new Error("expected the timeout to fire");
  return expectOk(result);
}

function gridOf(...cards: ReturnType<typeof card>[]) {
  return cards;
}

/* ------------------------------------------------------------------ */
/* startGame                                                           */
/* ------------------------------------------------------------------ */

describe("starting the game", () => {
  it("lets the host start and deals every player", () => {
    const state = startedGame(3, "easy");
    expect(state.phase).toBe("playing");
    expect(state.step.kind).toBe("setupPeek");
    for (const player of state.players) {
      expect(player.grid).toHaveLength(4);
      expect(player.peekTokens).toBe(1);
      expect(player.queenTokens).toBe(0);
    }
    expect(state.drawPile).toHaveLength(52 - 12);
    expect(state.discardPile).toHaveLength(0);
  });

  it("keeps the card count", () => {
    const state = startedGame(3);
    expect(countCards(state)).toBe(52);
    expect(new Set(allIds(state)).size).toBe(52);
  });

  it("refuses to start without the host", () => {
    const lobby = makeState({ playerCount: 3 });
    expect(expectError(act(lobby, { type: "startGame" }, "p1", START))).toBe("NOT_ALLOWED");
  });

  it("refuses to start with fewer than three players", () => {
    const lobby = makeState({ playerCount: 2 });
    expect(expectError(act(lobby, { type: "startGame" }, "p0", START))).toBe("NOT_ALLOWED");
  });

  it("refuses to start twice", () => {
    const state = startedGame(3);
    expect(expectError(act(state, { type: "startGame" }, "p0", START))).toBe("WRONG_PHASE");
  });
});

/* ------------------------------------------------------------------ */
/* setup peek                                                          */
/* ------------------------------------------------------------------ */

describe("setup peek", () => {
  it("gives every player one private peek", () => {
    const state = startedGame(3);
    const after = step(state, { type: "peek", cardIndex: 0 }, "p0");
    expect(after.players[0].peekTokens).toBe(0);
    expect(after.reveals).toHaveLength(1);
    expect(after.reveals[0].playerId).toBe("p0");
    expect(after.reveals[0].until).toBeGreaterThan(START);
  });

  it("rejects a peek on a card that is not in the grid", () => {
    const state = startedGame(3);
    expect(expectError(act(state, { type: "peek", cardIndex: 9 }, "p0", START))).toBe(
      "OUT_OF_RANGE",
    );
  });

  it("rejects a second peek in the same batch", () => {
    const state = startedGame(3);
    const after = step(state, { type: "peek", cardIndex: 0 }, "p0");
    expect(expectError(act(after, { type: "peek", cardIndex: 0 }, "p0", START))).toBe(
      "ALREADY_USED",
    );
  });

  it("starts the first turn once everybody peeked", () => {
    let state = startedGame(3);
    state = step(state, { type: "peek", cardIndex: 0 }, "p0");
    state = step(state, { type: "peek", cardIndex: 1 }, "p1");
    expect(state.step.kind).toBe("setupPeek");
    state = step(state, { type: "peek", cardIndex: 2 }, "p2");
    expect(state.step.kind).toBe("turnStart");
    expect(state.turnIndex).toBe(0);
  });

  it("clears the unused peek tokens when the window expires", () => {
    const state = startedGame(3);
    const after = timeout(state, START + 31_000);
    expect(after.step.kind).toBe("turnStart");
    for (const player of after.players) expect(player.peekTokens).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/* the turn                                                            */
/* ------------------------------------------------------------------ */

describe("drawing", () => {
  it("takes the top card of the center pile", () => {
    const state = makeFixture({
      grids: [gridOf(card("5", "S")), gridOf(card("6", "H")), gridOf(card("7", "D"))],
      drawPile: [card("8", "C"), card("9", "S")],
    });
    const after = step(state, { type: "draw" }, "p0");
    expect(after.step.kind).toBe("awaitChoice");
    if (after.step.kind !== "awaitChoice") throw new Error("unreachable");
    expect(after.step.drawn.id).toBe("d0-C-8");
    expect(after.drawPile.map((entry) => entry.id)).toEqual(["d0-S-9"]);
    expect(after.step.deadlineAt).toBe(START + 1 + 30_000);
  });

  it("rejects a draw from a player who is not up", () => {
    const state = makeFixture({
      grids: [gridOf(card("5", "S")), gridOf(card("6", "H")), gridOf(card("7", "D"))],
      drawPile: [card("8", "C")],
    });
    expect(expectError(act(state, { type: "draw" }, "p1", START))).toBe("NOT_YOUR_TURN");
  });

  it("rejects a draw outside the turn", () => {
    const state = makeFixture({
      grids: [gridOf(card("5", "S")), gridOf(card("6", "H")), gridOf(card("7", "D"))],
      step: { kind: "matchWindow", rank: "9", deadlineAt: START + 30_000 },
    });
    expect(expectError(act(state, { type: "draw" }, "p0", START))).toBe("WRONG_PHASE");
  });
});

describe("discarding the drawn card", () => {
  it("puts the card on the discard pile and opens a match window", () => {
    const state = makeFixture({
      grids: [gridOf(card("5", "S")), gridOf(card("6", "H")), gridOf(card("7", "D"))],
      drawPile: [card("9", "C")],
    });
    const drawn = step(state, { type: "draw" }, "p0");
    const after = step(drawn, { type: "discardDrawn" }, "p0");
    expect(after.discardPile.map((entry) => entry.id)).toEqual(["d0-C-9"]);
    expect(after.step.kind).toBe("matchWindow");
    if (after.step.kind !== "matchWindow") throw new Error("unreachable");
    expect(after.step.rank).toBe("9");
    expect(after.matchDoneBy).toEqual([]);
  });
});

describe("swapping the drawn card", () => {
  it("takes the grid slot and puts the old card face up on the discard pile", () => {
    const state = makeFixture({
      grids: [
        gridOf(card("2", "S"), card("3", "H")),
        gridOf(card("6", "H"), card("7", "D")),
        gridOf(card("7", "D"), card("8", "C")),
      ],
      drawPile: [card("9", "C")],
    });
    const drawn = step(state, { type: "draw" }, "p0");
    const after = step(drawn, { type: "swapDrawn", cardIndex: 1 }, "p0");

    expect(after.players[0].grid.map((entry) => entry.id)).toEqual(["d0-S-2", "d0-C-9"]);
    expect(after.players[0].grid).toHaveLength(2);
    expect(after.discardPile.map((entry) => entry.id)).toEqual(["d0-H-3"]);
    expect(after.step.kind).toBe("matchWindow");
    if (after.step.kind !== "matchWindow") throw new Error("unreachable");
    expect(after.step.rank).toBe("3");
  });

  it("rejects a swap with an index outside the grid", () => {
    const state = makeFixture({
      grids: [gridOf(card("2", "S")), gridOf(card("6", "H")), gridOf(card("7", "D"))],
      drawPile: [card("9", "C")],
    });
    const drawn = step(state, { type: "draw" }, "p0");
    expect(
      expectError(
        act(
          drawn,
          { type: "swapDrawn", cardIndex: 5, gridVersion: versionOf(drawn, "p0") },
          "p0",
          START,
        ),
      ),
    ).toBe("OUT_OF_RANGE");
  });
});

describe("selecting a card", () => {
  it("remembers the selected grid card", () => {
    const state = makeFixture({
      grids: [gridOf(card("2", "S"), card("6", "H")), gridOf(card("7", "D"))],
      drawPile: [card("9", "C")],
    });
    const drawn = step(state, { type: "draw" }, "p0");
    const after = step(drawn, { type: "selectCard", cardIndex: 1 }, "p0");
    expect(after.step.kind).toBe("awaitChoice");
    if (after.step.kind !== "awaitChoice") throw new Error("unreachable");
    expect(after.step.selectedIndex).toBe(1);
  });
});

/* ------------------------------------------------------------------ */
/* burning                                                             */
/* ------------------------------------------------------------------ */

describe("burning a matching card", () => {
  const windowState = (): GameState =>
    makeFixture({
      grids: [
        gridOf(card("7", "S"), card("2", "H")),
        gridOf(card("7", "D")),
        gridOf(card("3", "C")),
      ],
      drawPile: [card("9", "C"), card("4", "S")],
      discardPile: [card("7", "H")],
      step: { kind: "matchWindow", rank: "7", deadlineAt: START + 30_000 },
    });

  it("takes the card out of the grid and onto the discard pile", () => {
    const after = step(windowState(), { type: "burn", cardIndex: 0 }, "p0");
    expect(after.players[0].grid.map((entry) => entry.id)).toEqual(["d0-H-2"]);
    expect(after.discardPile.map((entry) => entry.id)).toEqual(["d0-H-7", "d0-S-7"]);
  });

  it("lets the active player burn as well", () => {
    const state = makeFixture({
      grids: [gridOf(card("7", "S")), gridOf(card("7", "D"))],
      discardPile: [card("7", "H")],
      step: { kind: "matchWindow", rank: "7", deadlineAt: START + 30_000 },
    });
    const after = step(state, { type: "burn", cardIndex: 0 }, "p0");
    expect(after.players[0].grid).toHaveLength(0);
  });

  it("keeps the player eligible to burn again", () => {
    const after = step(windowState(), { type: "burn", cardIndex: 0 }, "p0");
    expect(after.matchDoneBy).not.toContain("p0");
  });
});

describe("burning a card that does not match", () => {
  const windowState = (): GameState =>
    makeFixture({
      grids: [
        gridOf(card("2", "S"), card("4", "H")),
        gridOf(card("7", "D")),
        gridOf(card("3", "C")),
      ],
      drawPile: [card("9", "C"), card("4", "S")],
      discardPile: [card("7", "H")],
      step: { kind: "matchWindow", rank: "7", deadlineAt: START + 30_000 },
    });

  it("puts the card back face down in its own slot", () => {
    const after = step(windowState(), { type: "burn", cardIndex: 1 }, "p0");
    expect(after.players[0].grid[1].id).toBe("d0-H-4");
  });

  it("adds one penalty card from the center pile", () => {
    const after = step(windowState(), { type: "burn", cardIndex: 1 }, "p0");
    expect(after.players[0].grid).toHaveLength(3);
    expect(after.players[0].grid[2].id).toBe("d0-C-9");
    expect(after.drawPile.map((entry) => entry.id)).toEqual(["d0-S-4"]);
  });

  it("keeps the player eligible — repeated wrong burns each add a penalty", () => {
    let after = step(windowState(), { type: "burn", cardIndex: 1 }, "p0");
    expect(after.matchDoneBy).not.toContain("p0");
    expect(after.matchAttempts).toHaveLength(1);
    expect(after.matchAttempts[0]).toMatchObject({
      playerId: "p0",
      cardIndex: 1,
      correct: false,
      penalty: true,
    });

    after = step(after, { type: "burn", cardIndex: 0 }, "p0");
    expect(after.players[0].grid).toHaveLength(4);
    expect(after.players[0].grid[3].id).toBe("d0-S-4");
    expect(after.drawPile).toHaveLength(0);
    expect(after.matchAttempts).toHaveLength(2);
    expect(after.reveals.filter((reveal) => reveal.playerId === "p0")).toHaveLength(2);
  });

  it("records penalty: false when the center pile is empty", () => {
    let after = step(windowState(), { type: "burn", cardIndex: 1 }, "p0");
    after = step(after, { type: "burn", cardIndex: 0 }, "p0");
    const beforeCount = after.players[0].grid.length;
    const third = act(
      after,
      burnAction(after, "p0", 1),
      "p0",
      START + 3,
    );
    if (!third.ok) throw new Error("expected third wrong burn to apply");
    expect(third.state.players[0].grid).toHaveLength(beforeCount);
    expect(third.state.matchAttempts[2]).toMatchObject({
      playerId: "p0",
      correct: false,
      penalty: false,
    });
    expect(third.events[0]).toMatchObject({
      type: "burned",
      correct: false,
      rank: null,
      penalty: false,
    });
  });

  it("stops drawing penalty cards after the secret per-window cap", () => {
    const pile = Array.from({ length: MAX_PENALTIES_PER_WINDOW + 2 }, (_, index) => {
      const suits = ["S", "H", "D", "C"] as const;
      const ranks = ["9", "10", "J", "Q", "K", "A", "3", "5"] as const;
      return card(ranks[index]!, suits[index % suits.length]!);
    });
    let after = makeFixture({
      grids: [gridOf(card("2", "S"), card("4", "H")), gridOf(card("7", "D"))],
      drawPile: pile,
      discardPile: [card("7", "H")],
      step: { kind: "matchWindow", rank: "7", deadlineAt: START + 30_000 },
    });

    for (let attempt = 0; attempt < MAX_PENALTIES_PER_WINDOW; attempt++) {
      after = step(after, { type: "burn", cardIndex: 1 }, "p0");
    }
    expect(after.players[0].grid).toHaveLength(2 + MAX_PENALTIES_PER_WINDOW);
    expect(after.drawPile).toHaveLength(2);
    expect(after.matchAttempts).toHaveLength(MAX_PENALTIES_PER_WINDOW);

    // The next wrong burns still record and reveal, but draw no penalty.
    const capped = act(after, burnAction(after, "p0", 1), "p0", START + 10);
    if (!capped.ok) throw new Error("expected the capped wrong burn to apply");
    expect(capped.state.players[0].grid).toHaveLength(2 + MAX_PENALTIES_PER_WINDOW);
    expect(capped.state.drawPile).toHaveLength(2);
    expect(capped.state.matchAttempts.at(-1)).toMatchObject({
      playerId: "p0",
      correct: false,
      penalty: false,
    });
    expect(capped.events[0]).toMatchObject({
      type: "burned",
      correct: false,
      rank: null,
      penalty: false,
    });
  });

  it("lets a wrong burn be followed by a correct burn in the same window", () => {
    let after = step(windowState(), { type: "burn", cardIndex: 1 }, "p0");
    // p0's grid is now [2S, 4H, 9C]; add a 7 and burn it.
    const withMatch = {
      ...after,
      players: after.players.map((player) =>
        player.id === "p0" ? { ...player, grid: [...player.grid, card("7", "S")] } : player,
      ),
    };
    after = step(withMatch, { type: "burn", cardIndex: 3 }, "p0");
    expect(after.players[0].grid.some((entry) => entry.rank === "7")).toBe(false);
    expect(after.matchAttempts.map((entry) => entry.correct)).toEqual([false, true]);
    expect(after.matchDoneBy).not.toContain("p0");
  });

  it("takes penalty cards in server arrival order", () => {
    let state = step(windowState(), { type: "burn", cardIndex: 1 }, "p0");
    // p2's only card (3C) does not match the window rank 7, so this is a
    // second wrong burn: p1's 7D would be a correct burn.
    state = step(state, { type: "burn", cardIndex: 0 }, "p2");
    // p0 got the first card of the center pile (9C), p2 got the next (4S).
    expect(state.players[0].grid[state.players[0].grid.length - 1].id).toBe("d0-C-9");
    expect(state.players[2].grid[state.players[2].grid.length - 1].id).toBe("d0-S-4");
  });

  it("keeps the cards", () => {
    const after = step(windowState(), { type: "burn", cardIndex: 1 }, "p0");
    expect(countCards(after)).toBe(countCards(windowState()));
  });

  it("rejects a burn outside a match window", () => {
    const state = makeFixture({
      grids: [gridOf(card("2", "S")), gridOf(card("7", "D"))],
      step: { kind: "turnStart" },
    });
    expect(expectError(act(state, burnAction(state, "p0", 0), "p0", START))).toBe(
      "WRONG_PHASE",
    );
  });
});

/* ------------------------------------------------------------------ */
/* abilities                                                           */
/* ------------------------------------------------------------------ */

describe("the jack", () => {
  it("gives every player a peek token when it is discarded", () => {
    const state = makeFixture({
      grids: [gridOf(card("2", "H")), gridOf(card("3", "C")), gridOf(card("4", "D"))],
      drawPile: [card("J", "S"), card("9", "C")],
    });
    const drawn = step(state, { type: "draw" }, "p0");
    const after = step(drawn, { type: "discardDrawn" }, "p0");
    for (const player of after.players) expect(player.peekTokens).toBe(1);
    expect(after.step.kind).toBe("matchWindow");
  });

  it("opens the peek phase when the window closes", () => {
    const state = makeFixture({
      grids: [gridOf(card("2", "H")), gridOf(card("3", "C")), gridOf(card("4", "D"))],
      drawPile: [card("J", "S"), card("9", "C")],
    });
    const drawn = step(state, { type: "draw" }, "p0");
    const discarded = step(drawn, { type: "discardDrawn" }, "p0");
    const after = timeout(discarded, START + 31_000);
    expect(after.step.kind).toBe("awaitPeek");
  });

  it("gives every player a peek token when it is burned", () => {
    const state = makeFixture({
      grids: [gridOf(card("J", "S")), gridOf(card("2", "H")), gridOf(card("3", "C"))],
      discardPile: [card("J", "H")],
      step: { kind: "matchWindow", rank: "J", deadlineAt: START + 30_000 },
    });
    const after = step(state, { type: "burn", cardIndex: 0 }, "p0");
    for (const player of after.players) expect(player.peekTokens).toBe(1);
  });

  it("grants one token per jack in a batch", () => {
    const state = makeFixture({
      grids: [
        gridOf(card("J", "S"), card("J", "H")),
        gridOf(card("J", "D")),
        gridOf(card("3", "C")),
      ],
      discardPile: [card("J", "C")],
      step: { kind: "matchWindow", rank: "J", deadlineAt: START + 30_000 },
    });
    let after = step(state, { type: "burn", cardIndex: 0 }, "p0");
    after = step(after, { type: "burn", cardIndex: 0 }, "p1");
    for (const player of after.players) expect(player.peekTokens).toBe(2);
  });

  it("uses the peek tokens in the peek phase", () => {
    const state = makeFixture({
      grids: [gridOf(card("J", "S"), card("2", "H")), gridOf(card("3", "C"))],
      discardPile: [card("J", "H")],
      step: { kind: "awaitPeek", deadlineAt: START + 30_000 },
      peekTokens: [2, 0],
    });
    const after = step(state, { type: "peek", cardIndex: 0 }, "p0");
    expect(after.players[0].peekTokens).toBe(1);
    expect(after.reveals).toHaveLength(1);
  });

  it("refuses to peek the same card twice in one batch", () => {
    const state = makeFixture({
      grids: [gridOf(card("J", "S"), card("2", "H")), gridOf(card("3", "C"))],
      discardPile: [card("J", "H")],
      step: { kind: "awaitPeek", deadlineAt: START + 30_000 },
      peekTokens: [2, 0],
    });
    const after = step(state, { type: "peek", cardIndex: 0 }, "p0");
    expect(expectError(act(after, { type: "peek", cardIndex: 0 }, "p0", START))).toBe(
      "ALREADY_USED",
    );
    const other = step(after, { type: "peek", cardIndex: 1 }, "p0");
    expect(other.players[0].peekTokens).toBe(0);
  });

  it("ends the peek phase when every token is spent", () => {
    const state = makeFixture({
      grids: [gridOf(card("J", "S"), card("2", "H")), gridOf(card("3", "C"))],
      drawPile: [card("9", "C")],
      discardPile: [card("J", "H")],
      step: { kind: "awaitPeek", deadlineAt: START + 30_000 },
      peekTokens: [1, 0],
    });
    const after = step(state, { type: "peek", cardIndex: 0 }, "p0");
    expect(after.step.kind).toBe("turnStart");
    expect(after.turnIndex).toBe(1);
  });

  it("expires unused peek tokens when the phase times out", () => {
    const state = makeFixture({
      grids: [gridOf(card("J", "S")), gridOf(card("3", "C"))],
      drawPile: [card("9", "C")],
      discardPile: [card("J", "H")],
      step: { kind: "awaitPeek", deadlineAt: START + 30_000 },
      peekTokens: [1, 0],
    });
    const after = timeout(state, START + 31_000);
    expect(after.step.kind).toBe("turnStart");
    expect(after.players[0].peekTokens).toBe(0);
  });
});

describe("the queen", () => {
  const queenState = (): GameState =>
    makeFixture({
      grids: [
        gridOf(card("Q", "S"), card("2", "H")),
        gridOf(card("3", "C"), card("4", "D")),
        gridOf(card("5", "S")),
      ],
      drawPile: [card("9", "C")],
      discardPile: [card("Q", "H")],
      step: { kind: "awaitQueenSwap", deadlineAt: START + 30_000, resolverId: "p0" },
      queenTokens: [1, 0, 0],
    });

  it("gives the discarding player a queen token", () => {
    const state = makeFixture({
      grids: [gridOf(card("2", "H")), gridOf(card("3", "C")), gridOf(card("4", "D"))],
      drawPile: [card("Q", "S"), card("9", "C")],
    });
    const drawn = step(state, { type: "draw" }, "p0");
    const after = step(drawn, { type: "discardDrawn" }, "p0");
    expect(after.players[0].queenTokens).toBe(1);
    expect(after.players[1].queenTokens).toBe(0);
  });

  it("swaps two cards between two players and keeps them face down", () => {
    const after = step(
      queenState(),
      { type: "queenSwap", a: { playerId: "p0", cardIndex: 0 }, b: { playerId: "p1", cardIndex: 1 } },
      "p0",
    );
    expect(after.players[0].grid[0].id).toBe("d0-D-4");
    expect(after.players[1].grid[1].id).toBe("d0-S-Q");
    expect(after.players[0].queenTokens).toBe(0);
    expect(after.reveals).toHaveLength(0);
  });

  it("swaps two cards of the same grid and keeps every card", () => {
    const before = queenState();
    const after = step(
      before,
      { type: "queenSwap", a: { playerId: "p0", cardIndex: 0 }, b: { playerId: "p0", cardIndex: 1 } },
      "p0",
    );
    expect(after.players[0].grid.map((entry) => entry.id)).toEqual(["d0-H-2", "d0-S-Q"]);
    expect(after.players[0].queenTokens).toBe(0);
    expect(allIds(after).sort()).toEqual(allIds(before).sort());
  });

  it("refuses to swap a card with itself", () => {
    expect(
      expectError(
        act(
          queenState(),
          {
            type: "queenSwap",
            a: { playerId: "p0", cardIndex: 0 },
            b: { playerId: "p0", cardIndex: 0 },
          },
          "p0",
          START,
        ),
      ),
    ).toBe("INVALID_TARGET");
  });

  it("refuses a swap by a player without a token", () => {
    expect(
      expectError(
        act(
          queenState(),
          {
            type: "queenSwap",
            a: { playerId: "p0", cardIndex: 0 },
            b: { playerId: "p1", cardIndex: 1 },
          },
          "p1",
          START,
        ),
      ),
    ).toBe("NOT_YOUR_TURN");
  });

  it("lets the holder decline", () => {
    const after = step(queenState(), { type: "declineQueen" }, "p0");
    expect(after.players[0].queenTokens).toBe(0);
    expect(after.step.kind).toBe("turnStart");
    expect(after.turnIndex).toBe(1);
  });

  it("resolves one token at a time in seat order", () => {
    const state = makeFixture({
      grids: [gridOf(card("Q", "S")), gridOf(card("3", "C")), gridOf(card("5", "S"))],
      drawPile: [card("9", "C")],
      step: { kind: "awaitQueenSwap", deadlineAt: START + 30_000, resolverId: "p0" },
      queenTokens: [1, 1, 1],
    });
    const after = step(state, { type: "declineQueen" }, "p0");
    expect(after.step.kind).toBe("awaitQueenSwap");
    if (after.step.kind !== "awaitQueenSwap") throw new Error("unreachable");
    expect(after.step.resolverId).toBe("p1");
  });

  it("ends the phase when every token is used", () => {
    const state = makeFixture({
      grids: [gridOf(card("Q", "S")), gridOf(card("3", "C")), gridOf(card("5", "S"))],
      drawPile: [card("9", "C")],
      step: { kind: "awaitQueenSwap", deadlineAt: START + 30_000, resolverId: "p2" },
      queenTokens: [0, 0, 1],
      turnIndex: 2,
    });
    const after = step(state, { type: "declineQueen" }, "p2");
    expect(after.step.kind).toBe("turnStart");
    expect(after.turnIndex).toBe(0);
  });

  it("expires the remaining tokens when the phase times out", () => {
    const state = queenState();
    const after = timeout(state, START + 31_000);
    expect(after.step.kind).toBe("turnStart");
    expect(after.players[0].queenTokens).toBe(0);
  });

  it("kills a peeked reveal when the queen swap replaces the card", () => {
    const state = makeFixture({
      grids: [
        gridOf(card("Q", "S"), card("2", "H")),
        gridOf(card("3", "C"), card("4", "D")),
        gridOf(card("5", "S")),
      ],
      drawPile: [card("9", "C")],
      step: { kind: "awaitPeek", deadlineAt: START + 30_000 },
      peekTokens: [1, 0, 0],
      queenTokens: [1, 0, 0],
    });
    const peeked = step(state, { type: "peek", cardIndex: 0 }, "p0");
    expect(peeked.step.kind).toBe("awaitQueenSwap");
    expect(projectView(peeked, "p0", START + 1).myGrid[0].revealed?.rank).toBe("Q");

    const swapped = step(
      peeked,
      { type: "queenSwap", a: { playerId: "p0", cardIndex: 0 }, b: { playerId: "p1", cardIndex: 0 } },
      "p0",
    );
    expect(swapped.players[0].grid[0].id).toBe("d0-C-3");
    expect(projectView(swapped, "p0", START + 2).myGrid[0].revealed).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* dutch call                                                          */
/* ------------------------------------------------------------------ */

describe("dutch call", () => {
  const oneCardState = (): GameState =>
    makeFixture({
      grids: [gridOf(card("5", "S")), gridOf(card("6", "H")), gridOf(card("7", "D"))],
      drawPile: [card("8", "C"), card("9", "S"), card("10", "H")],
    });

  it("is refused with more than one card left", () => {
    const state = makeFixture({
      grids: [gridOf(card("5", "S"), card("2", "H")), gridOf(card("6", "H")), gridOf(card("7", "D"))],
      drawPile: [card("8", "C")],
    });
    expect(expectError(act(state, { type: "dutchCall" }, "p0", START))).toBe("NOT_ALLOWED");
  });

  it("is refused when it is not the player's turn", () => {
    expect(expectError(act(oneCardState(), { type: "dutchCall" }, "p1", START))).toBe(
      "NOT_YOUR_TURN",
    );
  });

  it("passes the turn without drawing", () => {
    const after = step(oneCardState(), { type: "dutchCall" }, "p0");
    expect(after.dutchCallerId).toBe("p0");
    expect(after.turnIndex).toBe(1);
    expect(after.step.kind).toBe("turnStart");
    expect(after.drawPile).toHaveLength(3);
  });

  it("ends the game when the turn comes back to the caller", () => {
    let state = step(oneCardState(), { type: "dutchCall" }, "p0");
    state = step(state, { type: "draw" }, "p1");
    state = step(state, { type: "discardDrawn" }, "p1");
    state = timeout(state, START + 40_000);
    expect(state.turnIndex).toBe(2);
    state = step(state, { type: "draw" }, "p2");
    state = step(state, { type: "discardDrawn" }, "p2");
    state = timeout(state, START + 80_000);
    expect(state.phase).toBe("over");
    expect(state.step.kind).toBe("gameOver");
    expect(state.result).not.toBeNull();
  });

  it("cannot be stacked", () => {
    const state = step(oneCardState(), { type: "dutchCall" }, "p0");
    expect(expectError(act(state, { type: "dutchCall" }, "p1", START))).toBe("NOT_ALLOWED");
  });
});

/* ------------------------------------------------------------------ */
/* end conditions                                                      */
/* ------------------------------------------------------------------ */

describe("end of the game", () => {
  it("ends when a player empties their grid", () => {
    const state = makeFixture({
      grids: [gridOf(card("7", "S")), gridOf(card("2", "H")), gridOf(card("3", "C"))],
      discardPile: [card("7", "H")],
      step: { kind: "matchWindow", rank: "7", deadlineAt: START + 30_000 },
    });
    const after = step(state, { type: "burn", cardIndex: 0 }, "p0");
    expect(after.phase).toBe("over");
    expect(after.result?.[0].playerId).toBe("p0");
    expect(after.result?.[0].wonOutright).toBe(true);
    expect(after.result?.[0].isWinner).toBe(true);
  });

  it("finishes the final turn when the center pile runs out", () => {
    let state = makeFixture({
      grids: [gridOf(card("5", "S")), gridOf(card("6", "H")), gridOf(card("7", "D"))],
      drawPile: [card("8", "C")],
    });
    state = step(state, { type: "draw" }, "p0");
    expect(state.drawPile).toHaveLength(0);
    state = step(state, { type: "discardDrawn" }, "p0");
    expect(state.phase).toBe("playing");
    expect(state.step.kind).toBe("matchWindow");
    state = timeout(state, START + 40_000);
    expect(state.phase).toBe("over");
    expect(state.result).not.toBeNull();
  });

  it("tallies every grid at the end", () => {
    const state = makeFixture({
      grids: [gridOf(card("5", "S")), gridOf(card("K", "S")), gridOf(card("7", "D"))],
      drawPile: [card("8", "C")],
    });
    const drawn = step(state, { type: "draw" }, "p0");
    const discarded = step(drawn, { type: "discardDrawn" }, "p0");
    const over = timeout(discarded, START + 40_000);
    expect(over.result?.map((row) => row.playerId)).toEqual(["p1", "p0", "p2"]);
    expect(over.result?.find((row) => row.playerId === "p1")?.total).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/* timeouts                                                            */
/* ------------------------------------------------------------------ */

describe("server enforced timeouts", () => {
  it("discards the drawn card when the choice window expires", () => {
    const state = makeFixture({
      grids: [gridOf(card("5", "S")), gridOf(card("6", "H")), gridOf(card("7", "D"))],
      drawPile: [card("9", "C")],
    });
    const drawn = step(state, { type: "draw" }, "p0");
    const after = timeout(drawn, START + 31_000);
    expect(after.discardPile.map((entry) => entry.id)).toEqual(["d0-C-9"]);
    expect(after.step.kind).toBe("matchWindow");
  });

  it("completes a pre-selected swap when the choice window expires", () => {
    const state = makeFixture({
      grids: [gridOf(card("2", "S"), card("3", "H")), gridOf(card("6", "H"))],
      drawPile: [card("9", "C")],
    });
    const drawn = step(state, { type: "draw" }, "p0");
    const selected = step(drawn, { type: "selectCard", cardIndex: 1 }, "p0");
    const after = timeout(selected, START + 31_000);
    expect(after.players[0].grid.map((entry) => entry.id)).toEqual(["d0-S-2", "d0-C-9"]);
    expect(after.discardPile.map((entry) => entry.id)).toEqual(["d0-H-3"]);
  });

  it("closes the match window when it expires", () => {
    const state = makeFixture({
      grids: [gridOf(card("5", "S")), gridOf(card("6", "H")), gridOf(card("7", "D"))],
      drawPile: [card("9", "C")],
      discardPile: [card("4", "C")],
      step: { kind: "matchWindow", rank: "4", deadlineAt: START + 30_000 },
    });
    const after = timeout(state, START + 31_000);
    expect(after.step.kind).toBe("turnStart");
    expect(after.turnIndex).toBe(1);
  });

  it("does nothing before the deadline", () => {
    const state = makeFixture({
      grids: [gridOf(card("5", "S")), gridOf(card("6", "H"))],
      drawPile: [card("9", "C")],
    });
    const drawn = step(state, { type: "draw" }, "p0");
    expect(applyTimeout(drawn, START + 1_000)).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* the match window's 20 s decision model (plan A17/A21)              */
/* ------------------------------------------------------------------ */

describe("the match window decision model", () => {
  /** A discarding turn that opens a window on rank 7. */
  const opened = (): GameState => {
    const state = makeFixture({
      grids: [
        gridOf(card("7", "S"), card("2", "H")),
        gridOf(card("7", "D")),
        gridOf(card("3", "C")),
      ],
      drawPile: [card("7", "C"), card("9", "S")],
    });
    const drawn = step(state, { type: "draw" }, "p0");
    return step(drawn, { type: "discardDrawn" }, "p0");
  };

  it("opens a 20 second window", () => {
    const state = opened();
    if (state.step.kind !== "matchWindow") throw new Error("expected a window");
    expect(state.step.deadlineAt).toBe(START + 1 + MATCH_WINDOW_MS);
    expect(MATCH_WINDOW_MS).toBe(20_000);
    expect(pendingInMatchWindow(state)).toEqual(["p0", "p1", "p2"]);
  });

  it("stays open while somebody is still deciding", () => {
    let state = step(opened(), { type: "finishMatching" }, "p0");
    expect(state.step.kind).toBe("matchWindow");
    expect(pendingInMatchWindow(state)).toEqual(["p1", "p2"]);
    state = step(state, { type: "finishMatching" }, "p1");
    expect(state.step.kind).toBe("matchWindow");
    expect(pendingInMatchWindow(state)).toEqual(["p2"]);
  });

  it("closes as soon as every player has finished, and announces it", () => {
    let state = step(opened(), { type: "finishMatching" }, "p1");
    state = step(state, { type: "finishMatching" }, "p2");
    expect(state.step.kind).toBe("matchWindow");
    const result = act(state, { type: "finishMatching" }, "p0", START + 5);
    if (!result.ok) throw new Error("expected window to close");
    expect(result.state.step.kind).toBe("turnStart");
    expect(result.events).toContainEqual({
      type: "matchWindowClosed",
      reason: "allDone",
    });
    expect(result.state.matchDoneBy).toEqual([]);
    expect(result.state.matchAttempts).toEqual([]);
  });

  it("does not close on a correct burn — the player may match again", () => {
    const state = opened();
    // p1 and p2 finish first.
    let after = step(state, { type: "finishMatching" }, "p1");
    after = step(after, { type: "finishMatching" }, "p2");
    const result = act(after, burnAction(after, "p0", 0), "p0", START + 5);
    if (!result.ok) throw new Error("expected correct burn to apply");
    expect(result.state.step.kind).toBe("matchWindow");
    expect(result.state.matchAttempts).toHaveLength(1);
    expect(result.state.matchAttempts[0]).toMatchObject({
      playerId: "p0",
      cardIndex: 0,
      correct: true,
      penalty: false,
    });
    expect(result.state.matchDoneBy).not.toContain("p0");
    expect(pendingInMatchWindow(result.state)).toEqual(["p0"]);
  });

  it("lets a player finish after a correct match or a wrong match", () => {
    let state = step(opened(), { type: "finishMatching" }, "p1");
    state = step(state, { type: "finishMatching" }, "p2");
    state = step(state, { type: "burn", cardIndex: 0 }, "p0");
    const afterCorrect = step(state, { type: "finishMatching" }, "p0");
    expect(afterCorrect.step.kind).toBe("turnStart");

    let wrongState = opened();
    wrongState = step(wrongState, { type: "finishMatching" }, "p0");
    // p1's only card is a 7; burning it at a non-matching card instead:
    wrongState = step(wrongState, { type: "finishMatching" }, "p1");
    wrongState = step(wrongState, { type: "finishMatching" }, "p2");
    expect(wrongState.step.kind).toBe("turnStart");
  });

  it("refuses a second finish and any burn after finishing", () => {
    const state = step(opened(), { type: "finishMatching" }, "p0");
    expect(expectError(act(state, { type: "finishMatching" }, "p0", START + 2))).toBe(
      "ALREADY_USED",
    );
    expect(expectError(act(state, burnAction(state, "p0", 0), "p0", START + 2))).toBe(
      "NOT_ALLOWED",
    );
  });

  it("refuses a burn with a stale gridVersion", () => {
    const state = opened();
    const stale = {
      type: "burn" as const,
      cardIndex: 0,
      gridVersion: state.players[0].gridVersion + 1,
    };
    expect(expectError(act(state, stale, "p0", START + 2))).toBe("STALE_VIEW");
  });

  it("refuses stale taps even after a correct burn and a penalty cancel out in length", () => {
    // Seed two live streams: gridVersion 1 after one correct burn, then a
    // wrong burn adds a penalty (+1) while another stale tap still carries v1.
    let state = opened();
    const initialVersion = state.players[0].gridVersion;
    state = step(state, { type: "burn", cardIndex: 0 }, "p0");
    expect(state.players[0].gridVersion).toBe(initialVersion + 1);
    state = step(state, { type: "finishMatching" }, "p1");
    state = step(state, { type: "finishMatching" }, "p2");
    const wrong = act(
      state,
      { type: "burn", cardIndex: 0, gridVersion: state.players[0].gridVersion },
      "p0",
      START + 2,
    );
    if (!wrong.ok) throw new Error("expected wrong burn to apply");
    // Length diversified only by chance; explicitly force the old length.
    expect(wrong.state.players[0].gridVersion).toBe(initialVersion + 2);
    expect(
      expectError(
        act(
          wrong.state,
          { type: "burn", cardIndex: 0, gridVersion: initialVersion + 1 },
          "p0",
          START + 3,
        ),
      ),
    ).toBe("STALE_VIEW");
  });

  it("closes on the timer, announces timeout and clears attempts", () => {
    let state = step(opened(), { type: "finishMatching" }, "p0");
    state = step(state, { type: "finishMatching" }, "p1");
    const result = applyTimeout(state, START + 1 + MATCH_WINDOW_MS);
    if (!result || !result.ok) throw new Error("expected timeout");
    expect(result.state.step.kind).toBe("turnStart");
    expect(result.state.matchDoneBy).toEqual([]);
    expect(result.state.matchAttempts).toEqual([]);
    expect(result.events).toContainEqual({
      type: "matchWindowClosed",
      reason: "timeout",
    });
  });

  it("finishes a disconnected player without waiting for the timer", () => {
    const state = opened();
    const resolved = resolveUnavailableInMatchWindow(state, "p1", START + 3_000);
    if (!resolved) throw new Error("expected a finish");
    expect(resolved.state.matchDoneBy).toEqual(["p1"]);
    expect(resolved.state.matchDoneBy).toContain("p1");
    expect(resolved.events).toEqual([
      { type: "matchDone", playerId: "p1", reason: "system" },
    ]);
  });

  it("does nothing for a player who already finished", () => {
    const state = step(opened(), { type: "finishMatching" }, "p0");
    expect(resolveUnavailableInMatchWindow(state, "p0", START + 3_000)).toBeNull();
  });
});

describe("a wrong burn's private reveal", () => {
  const windowState = (): GameState =>
    makeFixture({
      grids: [
        gridOf(card("2", "S"), card("4", "H")),
        gridOf(card("7", "D")),
        gridOf(card("3", "C")),
      ],
      drawPile: [card("9", "C"), card("4", "S")],
      discardPile: [card("7", "H")],
      step: { kind: "matchWindow", rank: "7", deadlineAt: START + MATCH_WINDOW_MS },
    });

  it("publishes no rank, only the slot, and reveals the face to the burner", () => {
    const result = act(windowState(), burnAction(windowState(), "p0", 1), "p0", START + 1);
    if (!result.ok) throw new Error("expected the burn to apply");
    expect(result.events[0]).toEqual({
      type: "burned",
      playerId: "p0",
      rank: null,
      correct: false,
      cardIndex: 1,
      penalty: true,
    });
    expect(result.state.reveals).toEqual([
      {
        playerId: "p0",
        cardIndex: 1,
        cardId: "d0-H-4",
        until: START + 1 + 8_000,
        kind: "wrongMatch",
      },
    ]);
  });

  it("keeps the burner eligible in the window", () => {
    const after = step(windowState(), { type: "burn", cardIndex: 1 }, "p0");
    expect(after.matchDoneBy).not.toContain("p0");
    expect(after.matchAttempts).toEqual([
      { playerId: "p0", cardIndex: 1, correct: false, penalty: true },
    ]);
  });
});


/* ------------------------------------------------------------------ */
/* Phase 7 — repeat attempts and the match bookkeeping                 */
/* ------------------------------------------------------------------ */

describe("repeat match attempts and grid versions", () => {
  it("removes two matching cards in one window with no index drift", () => {
    let state = makeFixture({
      grids: [
        gridOf(card("7", "S"), card("2", "H"), card("7", "D")),
        gridOf(card("3", "C")),
        gridOf(card("4", "C")),
      ],
      drawPile: [card("9", "C")],
      discardPile: [card("7", "H")],
      step: { kind: "matchWindow", rank: "7", deadlineAt: START + MATCH_WINDOW_MS },
    });
    state = step(state, { type: "burn", cardIndex: 0 }, "p0");
    expect(state.players[0].grid.map((entry) => entry.id)).toEqual([
      "d0-H-2",
      "d0-D-7",
    ]);
    state = step(state, { type: "burn", cardIndex: 1 }, "p0");
    expect(state.players[0].grid.map((entry) => entry.id)).toEqual(["d0-H-2"]);
    expect(state.discardPile.map((entry) => entry.id)).toEqual([
      "d0-H-7",
      "d0-S-7",
      "d0-D-7",
    ]);
    expect(state.matchAttempts).toEqual([
      { playerId: "p0", cardIndex: 0, correct: true, penalty: false },
      { playerId: "p0", cardIndex: 1, correct: true, penalty: false },
    ]);
    expect(state.players[0].gridVersion).toBe(2);
  });

  it("clears the window bookkeeping when a burn empties the grid and ends the game", () => {
    const state = makeFixture({
      grids: [gridOf(card("7", "S")), gridOf(card("3", "C")), gridOf(card("4", "C"))],
      drawPile: [card("9", "C")],
      discardPile: [card("7", "H")],
      step: { kind: "matchWindow", rank: "7", deadlineAt: START + MATCH_WINDOW_MS },
      matchDoneBy: ["p1"],
      matchAttempts: [
        { playerId: "p0", cardIndex: 0, correct: false, penalty: true },
        { playerId: "p1", cardIndex: 0, correct: false, penalty: true },
      ],
    });
    const after = step(state, { type: "burn", cardIndex: 0 }, "p0");
    expect(after.phase).toBe("over");
    expect(after.matchDoneBy).toEqual([]);
    expect(after.matchAttempts).toEqual([]);
  });

  it("bumps gridVersion on both sides of a queen swap", () => {
    const state = makeFixture({
      grids: [
        gridOf(card("Q", "S"), card("2", "H")),
        gridOf(card("3", "C"), card("4", "D")),
        gridOf(card("5", "S")),
      ],
      drawPile: [card("9", "C")],
      step: { kind: "awaitQueenSwap", deadlineAt: START + 30_000, resolverId: "p0" },
      queenTokens: [1, 0, 0],
    });
    const after = step(
      state,
      {
        type: "queenSwap",
        a: { playerId: "p0", cardIndex: 0 },
        b: { playerId: "p1", cardIndex: 1 },
      },
      "p0",
    );
    expect(after.players[0].gridVersion).toBe(1);
    expect(after.players[1].gridVersion).toBe(1);
    expect(after.players[2].gridVersion).toBe(0);
  });

  it("accumulates a queen token for each Queen burned in one window", () => {
    let state = makeFixture({
      grids: [
        gridOf(card("Q", "S"), card("Q", "H")),
        gridOf(card("2", "C")),
        gridOf(card("3", "C")),
      ],
      drawPile: [card("9", "C")],
      discardPile: [card("Q", "D")],
      step: { kind: "matchWindow", rank: "Q", deadlineAt: START + MATCH_WINDOW_MS },
    });
    state = step(state, { type: "burn", cardIndex: 0 }, "p0");
    state = step(state, { type: "burn", cardIndex: 0 }, "p0");
    expect(state.phase).toBe("over");
    expect(state.players[0].queenTokens).toBe(2);
    expect(state.matchDoneBy).toEqual([]);
    expect(state.matchAttempts).toEqual([]);
  });
});
