import { describe, expect, it } from "vitest";
import { projectView } from "./view";
import { applyTimeout } from "./engine";
import { assignPublicIds, buildDeck } from "./deck";
import { shuffle } from "./rng";
import { allIds, card, makeFixture, makeState, act, expectOk } from "./testkit";

const START = 1_000;

function fixture() {
  return makeFixture({
    grids: [
      [card("5", "S"), card("6", "H")],
      [card("7", "D"), card("8", "C")],
      [card("9", "S")],
    ],
    drawPile: [card("10", "H"), card("J", "D"), card("Q", "C")],
    discardPile: [card("2", "S"), card("3", "H")],
    step: { kind: "turnStart" },
  });
}

describe("view projection (plan §4.4)", () => {
  it("exposes opponent grids as a count only", () => {
    const view = projectView(fixture(), "p0", START);
    expect(view.players.map((player) => player.cardCount)).toEqual([2, 2, 1]);
    expect(view.myGrid).toHaveLength(2);
    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain("d0-D-7");
    expect(serialized).not.toContain("d0-C-8");
  });

  it("exposes the center pile as a count only", () => {
    const view = projectView(fixture(), "p0", START);
    expect(view.drawPileCount).toBe(3);
    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain("d0-H-10");
    expect(serialized).not.toContain("d0-D-J");
  });

  it("exposes only the top card of the discard pile", () => {
    const state = fixture();
    const view = projectView(state, "p0", START);
    const top = state.discardPile[1];
    expect(view.discardTop).toEqual({
      cardId: top.publicId,
      rank: "3",
      suit: "H",
      value: 3,
    });
    expect(JSON.stringify(view)).not.toContain("d0-S-2");
  });

  it("gives every card an opaque public id (Phase 8)", () => {
    const shuffled = shuffle(buildDeck(2), 99);
    const tagged = assignPublicIds(shuffled.items, shuffled.state);
    const ids = tagged.cards.map((entry) => entry.publicId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of tagged.cards) {
      // Opaque: a fixed-length token with no rank/suit/deck fragment in it.
      expect(entry.publicId).toMatch(/^k[0-9a-z]+$/);
      expect(entry.publicId.length).toBeGreaterThanOrEqual(10);
      expect(entry.publicId).not.toContain(entry.suit);
      expect(entry.publicId).not.toContain(`-${entry.rank}`);
    }
  });

  it("never projects a hidden card's public id", () => {
    const lobby = makeState({ playerCount: 3 });
    const started = expectOk(act(lobby, { type: "startGame" }, "p0", START));
    const now = START + 32_000;
    const ready = expectOk(applyTimeout(started, START + 31_000)!);
    const drawn = expectOk(act(ready, { type: "draw" }, "p0", now));
    if (drawn.step.kind !== "awaitChoice") throw new Error("expected awaitChoice");

    const all = allIds(drawn);
    const drawnId = drawn.step.drawn.publicId;
    for (const viewer of ["p0", "p1", "p2"]) {
      const view = projectView(drawn, viewer, now);
      const serialized = JSON.stringify(view);
      expect(serialized).not.toMatch(/d\d-[SHDC]-/);
      // The actor's own grid ids are exposed (hidden values stay hidden)…
      const me = drawn.players.find((player) => player.id === viewer)!;
      for (const entry of me.grid) {
        expect(entry.publicId).not.toBe(drawnId);
        expect(serialized).toContain(`"cardId":"${entry.publicId}"`);
      }
      // …but never the draw pile, never another player's hidden grid, and
      // the drawn card's id only for the player who drew it.
      for (const entry of drawn.drawPile) {
        expect(serialized).not.toContain(`"${entry.publicId}"`);
      }
      for (const other of drawn.players) {
        if (other.id === viewer) continue;
        for (const entry of other.grid) {
          expect(serialized).not.toContain(`"${entry.publicId}"`);
        }
      }
      if (viewer === "p0") {
        expect(view.drawnCard?.cardId).toBe(drawnId);
      } else {
        expect(view.drawnCard).toBeNull();
        expect(serialized).not.toContain(`"${drawnId}"`);
      }
      expect(all.length).toBeGreaterThan(0);
    }
  });

  it("reports the discard pile as a count and the server clock (Phase 4 fields)", () => {
    const view = projectView(fixture(), "p0", START);
    expect(view.discardPileCount).toBe(2);
    expect(view.serverNow).toBe(START);
  });

  it("exposes no card identity through the Phase 4 metadata fields", () => {
    const state = makeFixture({
      grids: [[card("5", "S"), card("K", "H")], [card("Q", "C")]],
      drawPile: [card("10", "H"), card("J", "D")],
      discardPile: [card("2", "S"), card("3", "H")],
      step: { kind: "matchWindow", rank: "3", deadlineAt: START + 30_000 },
    });
    state.players[1].connected = false;
    state.players[1].disconnectedAt = START - 18_000;
    for (const playerId of ["p0", "p1", "p2"]) {
      const view = projectView(state, playerId, START);
      // The disconnected player's countdown is derivable…
      expect(view.players[1].disconnectedAt).toBe(START - 18_000);
      // …but the serialized view still carries no card identity from any
      // grid or pile beyond the sanctioned projections.
      const serialized = JSON.stringify(view);
      expect(serialized).not.toContain("d0-C-Q");
      expect(serialized).not.toContain("d0-K-H");
      expect(serialized).not.toContain("d0-H-J");
      expect(serialized).not.toContain('"deck"');
    }
  });

  it("reports a connected player's disconnectedAt as null", () => {
    const view = projectView(fixture(), "p0", START);
    for (const player of view.players) {
      expect(player.disconnectedAt).toBeNull();
    }
  });

  it("shows a reveal to its owner only", () => {
    const state = makeFixture({
      grids: [[card("5", "S")], [card("6", "H")]],
      reveals: [
        { playerId: "p0", cardIndex: 0, cardId: "d0-S-5", until: START + 8_000, kind: "jack" },
        { playerId: "p1", cardIndex: 0, cardId: "d0-H-6", until: START + 8_000, kind: "jack" },
      ],
    });
    const mine = projectView(state, "p0", START);
    expect(mine.myGrid[0].revealed).toEqual({ rank: "5", suit: "S", value: 5 });
    expect(mine.myGrid[0].revealedUntil).toBe(START + 8_000);

    const theirs = projectView(state, "p1", START);
    expect(theirs.myGrid[0].revealed).toEqual({ rank: "6", suit: "H", value: 6 });
    expect(projectView(state, "p2", START).myGrid).toHaveLength(0);
  });

  it("drops a reveal once it expired", () => {
    const state = makeFixture({
      grids: [[card("5", "S")], [card("6", "H")]],
      reveals: [{ playerId: "p0", cardIndex: 0, cardId: "d0-S-5", until: START + 8_000, kind: "jack" }],
    });
    const view = projectView(state, "p0", START + 8_001);
    expect(view.myGrid[0].revealed).toBeNull();
    expect(view.myGrid[0].revealedUntil).toBeNull();
  });

  it("kills a reveal when a queen swap replaces the card in that slot", () => {
    const state = makeFixture({
      grids: [[card("5", "S")], [card("6", "H")]],
      reveals: [{ playerId: "p0", cardIndex: 0, cardId: "d0-S-5", until: START + 8_000, kind: "jack" }],
    });
    const swapped = {
      ...state,
      players: state.players.map((player) =>
        player.id === "p0" ? { ...player, grid: [card("10", "D")] } : player,
      ),
    };
    const view = projectView(swapped, "p0", START + 1_000);
    expect(view.myGrid[0].revealed).toBeNull();
    expect(view.myGrid[0].revealedUntil).toBeNull();
  });

  it("shows the drawn card to the active player only", () => {
    const lobby = makeState({ playerCount: 3 });
    const started = expectOk(act(lobby, { type: "startGame" }, "p0", START));
    const ready = expectOk(applyTimeout(started, START + 31_000)!);
    const drawn = expectOk(act(ready, { type: "draw" }, "p0", START + 32_000));
    expect(drawn.step.kind).toBe("awaitChoice");

    const active = projectView(drawn, "p0", START + 32_000);
    expect(active.drawnCard).not.toBeNull();
    expect(active.drawnCard?.rank).toBe(
      drawn.step.kind === "awaitChoice" ? drawn.step.drawn.rank : null,
    );

    const other = projectView(drawn, "p1", START + 32_000);
    expect(other.drawnCard).toBeNull();
  });

  it("reports the current step and the deadline", () => {
    const view = projectView(fixture(), "p0", START);
    expect(view.stepKind).toBe("turnStart");
    expect(view.deadlineAt).toBeNull();
    expect(view.turnPlayerId).toBe("p0");
  });

  it("reports the match window to everybody", () => {
    const state = makeFixture({
      grids: [[card("5", "S")], [card("6", "H")]],
      step: { kind: "matchWindow", rank: "4", deadlineAt: START + 30_000 },
    });
    expect(projectView(state, "p0", START).matchWindow).toMatchObject({
      rank: "4",
      deadlineAt: START + 30_000,
    });
    expect(projectView(state, "p1", START).matchWindow).not.toBeNull();
    expect(projectView(state, "p0", START).canBurn).toBe(true);
  });

  it("reports the window's progress and the viewer's private match counts", () => {
    const state = makeFixture({
      grids: [[card("5", "S")], [card("6", "H")], [card("7", "D")]],
      step: { kind: "matchWindow", rank: "4", deadlineAt: START + 20_000 },
      matchDoneBy: ["p1"],
      matchAttempts: [
        { playerId: "p0", cardIndex: 0, correct: false, penalty: true },
        { playerId: "p0", cardIndex: 0, correct: true, penalty: false },
        { playerId: "p1", cardIndex: 0, correct: false, penalty: false },
      ],
    });
    const view = projectView(state, "p0", START);
    expect(view.matchWindow).toEqual({
      rank: "4",
      deadlineAt: START + 20_000,
      done: ["p1"],
      pending: ["p0", "p2"],
      total: 3,
    });
    expect(view.canFinishMatching).toBe(true);
    expect(view.myMatch).toEqual({
      done: false,
      attempts: 2,
      correct: 1,
      wrong: 1,
      penalties: 1,
      last: "correct",
    });
    expect(view.myGridVersion).toBe(0);

    const p1View = projectView(state, "p1", START);
    expect(p1View.canFinishMatching).toBe(false);
    expect(p1View.canBurn).toBe(false);
    expect(p1View.myMatch).toMatchObject({ done: true, attempts: 1 });
    expect(projectView(state, "p2", START).myMatch).toEqual({
      done: false,
      attempts: 0,
      correct: 0,
      wrong: 0,
      penalties: 0,
      last: null,
    });
    // No opponent's card identity leaks through match attempt metadata.
    expect(JSON.stringify(view)).not.toContain("d0-D-7");
  });

  it("reports the viewer's own gridVersion from the player state", () => {
    const state = makeFixture({
      grids: [[card("5", "S")], [card("6", "H")], [card("7", "D")]],
      gridVersions: [3, 5, 0],
    });
    expect(projectView(state, "p0", START).myGridVersion).toBe(3);
    expect(projectView(state, "p1", START).myGridVersion).toBe(5);
    expect(projectView(state, "p2", START).myGridVersion).toBe(0);
  });

  it("reveals a wrong match to the burner only and never leaks the card id", () => {
    const state = makeFixture({
      grids: [[card("5", "S"), card("6", "H")], [card("7", "D")]],
      reveals: [
        {
          playerId: "p0",
          cardIndex: 0,
          cardId: "d0-S-5",
          until: START + 8_000,
          kind: "wrongMatch",
        },
      ],
    });
    const mine = projectView(state, "p0", START);
    expect(mine.myGrid[0].revealed).toEqual({ rank: "5", suit: "S", value: 5 });
    const theirs = projectView(state, "p1", START);
    expect(theirs.myGrid[0].revealed).toBeNull();
    expect(theirs.activePeeks).toEqual([
      {
        playerId: "p0",
        targetPlayerId: "p0",
        cardIndex: 0,
        until: START + 8_000,
        kind: "wrongMatch",
      },
    ]);
    expect(JSON.stringify(theirs)).not.toContain("d0-S-5");
  });

  it("picks the latest live reveal when a slot has several", () => {
    const state = makeFixture({
      grids: [[card("5", "S")]],
      reveals: [
        { playerId: "p0", cardIndex: 0, cardId: "d0-S-5", until: START + 4_000, kind: "wrongMatch" },
        { playerId: "p0", cardIndex: 0, cardId: "d0-S-5", until: START + 8_000, kind: "wrongMatch" },
      ],
    });
    const view = projectView(state, "p0", START);
    expect(view.myGrid[0].revealedUntil).toBe(START + 8_000);
    expect(view.activePeeks[0].until).toBe(START + 8_000);
  });

  it("reports the selected slot to the active player only", () => {
    const state = makeFixture({
      grids: [[card("5", "S"), card("6", "H")], [card("7", "D")]],
      drawPile: [card("9", "C")],
      step: {
        kind: "awaitChoice",
        drawn: card("9", "C"),
        selectedIndex: 1,
        deadlineAt: START + 30_000,
      },
    });
    expect(projectView(state, "p0", START).selectedIndex).toBe(1);
    expect(projectView(state, "p1", START).selectedIndex).toBeNull();
  });

  it("publishes a live peek as slot metadata, never as a card value", () => {
    const state = makeFixture({
      grids: [[card("5", "S")], [card("6", "H")]],
      reveals: [
        { playerId: "p0", cardIndex: 0, cardId: "d0-S-5", until: START + 8_000, kind: "jack" },
      ],
    });
    const view = projectView(state, "p1", START);
    expect(view.activePeeks).toEqual([
      {
        playerId: "p0",
        targetPlayerId: "p0",
        cardIndex: 0,
        until: START + 8_000,
        kind: "jack",
      },
    ]);
    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain("d0-S-5");
    expect(serialized).not.toContain('"value"');
    expect(view.myGrid[0].revealed).toBeNull();
  });

  it("drops a peek whose slot no longer holds the revealed card", () => {
    const state = makeFixture({
      grids: [[card("6", "S")], [card("5", "H")]],
      reveals: [
        { playerId: "p0", cardIndex: 0, cardId: "d0-S-5", until: START + 8_000, kind: "jack" },
      ],
    });
    expect(projectView(state, "p0", START).activePeeks).toEqual([]);
  });

  it("computes the action flags", () => {
    const state = fixture();
    const view = projectView(state, "p0", START);
    expect(view.canDraw).toBe(true);
    expect(view.canDiscardDrawn).toBe(false);
    expect(view.canSwapDrawn).toBe(false);
    expect(view.canDutchCall).toBe(false);

    const waiting = projectView(state, "p1", START);
    expect(waiting.canDraw).toBe(false);
  });

  it("allows the dutch call with exactly one card left", () => {
    const state = makeFixture({
      grids: [[card("5", "S")], [card("6", "H")]],
      step: { kind: "turnStart" },
    });
    expect(projectView(state, "p0", START).canDutchCall).toBe(true);
    expect(projectView(state, "p1", START).canDutchCall).toBe(false);
  });

  it("reports the players of the room", () => {
    const view = projectView(fixture(), "p0", START);
    expect(view.players.map((player) => player.name)).toEqual([
      "Player 1",
      "Player 2",
      "Player 3",
    ]);
    expect(view.players[0].isHost).toBe(true);
    expect(view.youId).toBe("p0");
  });

  it("reports the result at the end of the game", () => {
    const state = makeFixture({
      grids: [[card("5", "S")], [card("6", "H")]],
      phase: "over",
      step: { kind: "gameOver" },
    });
    const view = projectView(state, "p0", START);
    expect(view.phase).toBe("over");
    expect(view.turnPlayerId).toBeNull();
  });
});
