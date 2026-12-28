import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGameServer, type GameServer } from "./app";
import { Bot, delay } from "./bots";
import type { GameState, Rank, Suit } from "../game/types";
import type { Room } from "./rooms";
import { broadcastViews } from "./transport";

/**
 * End-to-end tests over a real socket.
 *
 * These are the Phase 2 exit criteria:
 *  - several headless clients complete a full game over sockets
 *  - no client ever observes another player's card values
 *  - an idle player is auto-moved by the server
 */

let server: GameServer;
let url: string;

beforeEach(async () => {
  // The sweeper is driven by hand so the tests do not have to wait 30
  // seconds for the server-enforced deadlines.
  server = createGameServer({ autoStart: false });
  const port = await server.listen(0);
  url = `http://localhost:${port}`;
});

afterEach(async () => {
  await server.close();
});

function roomOf(code: string): Room {
  const room = server.rooms.get(code);
  if (!room) throw new Error("no such room");
  return room;
}

/**
 * Shortens the deadline of the current step so the sweeper fires at once.
 * A step is only shortened once, otherwise the deadline would be pushed
 * forward forever and the game would never move.
 */
function shortenDeadline(room: Room, shortened: Set<number>): void {
  const state = room.state;
  if (!state) return;
  const step = state.step;
  if (!("deadlineAt" in step) || typeof step.deadlineAt !== "number") return;
  if (shortened.has(step.deadlineAt)) return;
  shortened.add(step.deadlineAt);
  const soon = Date.now() + 25;
  state.step = { ...step, deadlineAt: soon };
  shortened.add(soon);
}

/** Expires the deadline of the current step right now. */
function expireDeadline(room: Room): void {
  const state = room.state;
  if (!state) return;
  const step = state.step;
  if (!("deadlineAt" in step) || typeof step.deadlineAt !== "number") return;
  state.step = { ...step, deadlineAt: Date.now() - 1 };
}

/**
 * Runs the game forward. `skipPeek` leaves the setup peek alone so the
 * bots really do peek (which is what produces reveals).
 */
async function drive(
  until: () => boolean,
  options: { timeoutMs?: number; skipPeek?: boolean; onTick?: () => void } = {},
): Promise<void> {
  const deadline = Date.now() + (options.timeoutMs ?? 15_000);
  const shortened = new Set<number>();
  while (!until()) {
    if (Date.now() > deadline) throw new Error("the game did not finish in time");
    const room = [...server.rooms.all()][0];
    if (room) {
      if (!(options.skipPeek && room.state?.step.kind === "setupPeek")) {
        shortenDeadline(room, shortened);
      }
      server.sweeper.tick(Date.now());
    }
    options.onTick?.();
    await delay(2);
  }
}

async function threeBots(autoPlay = true): Promise<Bot[]> {
  const bots = ["Ada", "Grace", "Alan"].map(
    (name) => new Bot({ name, url, autoPlay }),
  );
  await Promise.all(bots.map((bot) => bot.connect()));
  return bots;
}

async function seatThree(bots: Bot[]): Promise<string> {
  const code = await bots[0].createRoom();
  await bots[1].joinRoom(code);
  await bots[2].joinRoom(code);
  await bots[0].waitFor(() => bots[0].lobby?.players.length === 3);
  return code;
}

/* ------------------------------------------------------------------ */
/* helpers for the leak test                                           */
/* ------------------------------------------------------------------ */

/** Every `rank` + `suit` pair that appears anywhere in a payload. */
function collectCardIdentities(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) collectCardIdentities(item, out);
    return out;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.rank === "string" && typeof record.suit === "string") {
      out.push(`${record.rank}${record.suit}`);
    }
    for (const entry of Object.values(record)) collectCardIdentities(entry, out);
  }
  return out;
}

function isGameOverPayload(payload: unknown): boolean {
  if (!payload || typeof payload !== "object") return false;
  const record = payload as Record<string, unknown>;
  if (record.view && typeof record.view === "object") {
    const view = record.view as Record<string, unknown>;
    return view.phase === "over";
  }
  if (record.event && typeof record.event === "object") {
    const event = record.event as Record<string, unknown>;
    return event.type === "gameOver";
  }
  return false;
}

function pair(card: { rank: Rank; suit: Suit }): string {
  return `${card.rank}${card.suit}`;
}

function allowedPairs(state: GameState, playerId: string): Set<string> {
  const allowed = new Set<string>();
  // Everything on the discard pile is public.
  for (const card of state.discardPile) allowed.add(pair(card));
  // A player may know their own cards.
  const me = state.players.find((player) => player.id === playerId);
  for (const card of me?.grid ?? []) allowed.add(pair(card));
  // The drawn card is visible to the active player only.
  if (state.step.kind === "awaitChoice" && state.turnIndex < state.players.length) {
    const active = state.players[state.turnIndex];
    if (active && active.id === playerId) allowed.add(pair(state.step.drawn));
  }
  return allowed;
}

/* ------------------------------------------------------------------ */
/* tests                                                               */
/* ------------------------------------------------------------------ */

describe("a full game over sockets", () => {
  it("lets three clients play from the lobby to the final standings", async () => {
    const bots = await threeBots();
    const code = await seatThree(bots);

    bots[0].act({ type: "startGame" });
    await bots[0].waitFor(() => bots[0].view?.phase === "playing");

    await drive(() => bots[0].view?.phase === "over");

    for (const bot of bots) {
      expect(bot.view?.phase).toBe("over");
      expect(bot.view?.result).not.toBeNull();
      expect(bot.view?.result?.length).toBe(3);
    }

    const state = roomOf(code).state;
    expect(state?.phase).toBe("over");
    expect(state?.result?.[0].isWinner).toBe(true);
    // Every card is still accounted for.
    expect(state?.result?.reduce((sum, standing) => sum + standing.cardCount, 0)).toBe(
      state?.players.reduce((sum, player) => sum + player.grid.length, 0),
    );

    for (const bot of bots) bot.close();
  });

  it("never shows one player the cards of another", async () => {
    const bots = await threeBots();
    const code = await seatThree(bots);

    // Track what each client is allowed to know, as the game moves on.
    const allowed = new Map<string, Set<string>>();
    for (const bot of bots) allowed.set(bot.name, new Set());

    bots[0].act({ type: "startGame" });
    await bots[0].waitFor(() => bots[0].view?.phase === "playing");

    await drive(
      () => bots[0].view?.phase === "over",
      {
        timeoutMs: 20_000,
        skipPeek: true,
        onTick: () => {
          // Whatever a client was allowed to see at this moment stays
          // allowed for the rest of the game.
          const state = roomOf(code).state;
          if (!state) return;
          for (const bot of bots) {
            const id = bot.view?.youId;
            if (!id) continue;
            const mine = allowed.get(bot.name) as Set<string>;
            for (const identity of allowedPairs(state, id)) mine.add(identity);
          }
        },
      },
    );

    const room = roomOf(code);
    const state = room.state;
    expect(state).toBeTruthy();
    if (!state) return;

    for (const bot of bots) {
      const mine = allowed.get(bot.name) as Set<string>;
      // Everything that was public during the game, plus the bot's own cards.
      for (const card of state.discardPile) mine.add(pair(card));
      const player = state.players.find((entry) => entry.name === bot.name);
      for (const card of player?.grid ?? []) mine.add(pair(card));

      const seen = new Set<string>();
      for (const payload of bot.raw) {
        if (isGameOverPayload(payload)) continue;
        for (const identity of collectCardIdentities(payload)) seen.add(identity);
      }

      const leaked = [...seen].filter((identity) => !mine.has(identity));
      expect(leaked, `${bot.name} saw ${leaked.join(", ")}`).toEqual([]);
    }

    for (const bot of bots) bot.close();
  });

  it("shows the drawn card to the active player only", async () => {
    const bots = await threeBots(false);
    const code = await seatThree(bots);

    bots[0].act({ type: "startGame" });
    await bots[0].waitFor(() => bots[0].view?.phase === "playing");

    // Skip the setup peek.
    const room = roomOf(code);
    expireDeadline(room);
    server.sweeper.tick(Date.now());
    await bots[0].waitFor(() => bots[0].view?.stepKind === "turnStart");

    // The active player draws.
    bots[0].act({ type: "draw" });
    await bots[0].waitFor(() => bots[0].view?.drawnCard !== null);

    const active = bots.find((bot) => bot.view?.drawnCard !== null);
    expect(active).toBeTruthy();
    for (const bot of bots) {
      if (bot === active) continue;
      expect(bot.view?.drawnCard ?? null).toBeNull();
    }

    for (const bot of bots) bot.close();
  });
});

describe("rematching over sockets", () => {
  it("emits gameStarted before the first playing view on start and rematch", async () => {
    const bots = await threeBots();
    await seatThree(bots);

    const indexOfStarted = (bot: Bot): number =>
      bot.raw.findIndex((payload) => {
        const record = payload as { event?: { type?: string } };
        return record.event?.type === "gameStarted";
      });
    const indexOfPlayingView = (bot: Bot): number =>
      bot.raw.findIndex((payload) => {
        const record = payload as { view?: { phase?: string } };
        return record.view?.phase === "playing";
      });

    for (const bot of bots) bot.resetRaw();
    bots[0].act({ type: "startGame" });
    for (const bot of bots) {
      await bot.waitFor(() => bot.view?.phase === "playing");
    }
    for (const bot of bots) {
      expect(indexOfStarted(bot)).toBeGreaterThanOrEqual(0);
      expect(indexOfPlayingView(bot)).toBeGreaterThan(indexOfStarted(bot));
    }

    await drive(() => bots[0].view?.phase === "over");
    for (const bot of bots) bot.resetRaw();
    await bots[0].rematch();
    for (const bot of bots) {
      await bot.waitFor(() => bot.view?.phase === "playing");
      expect(indexOfStarted(bot)).toBeGreaterThanOrEqual(0);
      expect(indexOfPlayingView(bot)).toBeGreaterThan(indexOfStarted(bot));
    }

    for (const bot of bots) bot.close();
  });

  it("deals the next game for the same seats straight after the results", async () => {
    const bots = await threeBots();
    const code = await seatThree(bots);

    bots[0].act({ type: "startGame" });
    await bots[0].waitFor(() => bots[0].view?.phase === "playing");
    await drive(() => bots[0].view?.phase === "over");

    // The finished game's payloads legitimately contain every card
    // identity (the results screen shows all grids), so they are reset
    // before the rematch — the leak check below reads the fresh deal
    // only.
    for (const bot of bots) bot.resetRaw();

    const rematch = await bots[0].rematch();
    expect(rematch.phase).toBe("playing");
    expect(rematch.stepKind).toBe("setupPeek");
    // A fresh deal starts with an empty discard pile (plan §10).
    expect(rematch.discardPileCount).toBe(0);

    // Every seat got its own projection of the fresh deal.
    for (const bot of bots) {
      await bot.waitFor(() => bot.view?.phase === "playing");
      expect(bot.view?.stepKind).toBe("setupPeek");
    }
    const state = roomOf(code).state;
    expect(state?.phase).toBe("playing");
    expect(state?.step.kind).toBe("setupPeek");

    // Nothing was leaked with the fresh deal: whatever identities appear
    // in a client's payloads are cards that client is allowed to know —
    // at this point only its own peeked grid cards.
    for (const bot of bots) {
      const youId = bot.view?.youId;
      if (!youId) continue;
      const current = roomOf(code).state;
      if (!current) continue;
      const mine = allowedPairs(current, youId);
      const seen = new Set<string>();
      for (const payload of bot.raw) {
        if (isGameOverPayload(payload)) continue;
        for (const identity of collectCardIdentities(payload)) seen.add(identity);
      }
      const leaked = [...seen].filter((identity) => !mine.has(identity));
      expect(leaked, `${bot.name} saw ${leaked.join(", ")} in the fresh deal`).toEqual([]);
    }

    for (const bot of bots) bot.close();
  });

  it("refuses a non-host rematch and keeps the finished game", async () => {
    const bots = await threeBots();
    const code = await seatThree(bots);

    bots[0].act({ type: "startGame" });
    await bots[0].waitFor(() => bots[0].view?.phase === "playing");
    await drive(() => bots[0].view?.phase === "over");

    const before = JSON.stringify(roomOf(code).state);
    bots[1].socket.emit("room:rematch", {});
    await bots[1].waitFor(() => bots[1].errors.length > 0);
    expect(bots[1].errors[0].code).toBe("NOT_ALLOWED");
    expect(bots[1].errors[0].message).toBe("Only the host can start the next game.");
    // The room stays over: the standings every client shows are intact.
    expect(JSON.stringify(roomOf(code).state)).toBe(before);
    expect(bots[1].view?.phase).toBe("over");

    for (const bot of bots) bot.close();
  });

  it("keeps a seat token valid across the rematch", async () => {
    const bots = await threeBots();
    const code = await seatThree(bots);
    const token = bots[2].seatToken;
    expect(token).toBeTruthy();

    bots[0].act({ type: "startGame" });
    await bots[0].waitFor(() => bots[0].view?.phase === "playing");
    await drive(() => bots[0].view?.phase === "over");

    await bots[0].rematch();
    await bots[0].waitFor(() => bots[0].view?.phase === "playing");

    // The player reloads the page after the rematch: the same seat token
    // restores their seat in the fresh game.
    const returning = new Bot({ name: "Alan", url, autoPlay: false });
    await returning.connect();
    await returning.resume(code, token as string);
    await returning.waitFor(() => returning.view?.phase === "playing");
    expect(returning.view?.youId).toBe(bots[2].view?.youId);
    expect(roomOf(code).players.map((player) => player.name)).toEqual([
      "Ada",
      "Grace",
      "Alan",
    ]);

    returning.close();
    for (const bot of bots) bot.close();
  });
});

describe("server enforcement", () => {
  it("auto-moves an idle player when the deadline passes", async () => {
    const bots = await threeBots(false);
    const code = await seatThree(bots);

    bots[0].act({ type: "startGame" });
    await bots[0].waitFor(() => bots[0].view?.phase === "playing");

    const room = roomOf(code);
    expireDeadline(room);
    server.sweeper.tick(Date.now());
    await bots[0].waitFor(() => bots[0].view?.stepKind === "turnStart");

    // The active player draws and then goes idle.
    bots[0].act({ type: "draw" });
    await bots[0].waitFor(() => bots[0].view?.stepKind === "awaitChoice");

    const state = roomOf(code).state;
    expect(state?.step.kind).toBe("awaitChoice");
    if (state?.step.kind !== "awaitChoice") return;
    // The server gives the player 30 seconds to decide.
    expect(state.step.deadlineAt - Date.now()).toBeGreaterThan(25_000);
    expect(state.step.deadlineAt - Date.now()).toBeLessThanOrEqual(30_000);

    // Nothing happens... until the deadline passes.
    const before = roomOf(code).state;
    expireDeadline(roomOf(code));
    server.sweeper.tick(Date.now());
    const after = roomOf(code).state;
    expect(after).not.toBe(before);
    expect(after?.step.kind).toBe("matchWindow");
    // The drawn card went to the discard pile, as the rules say.
    expect(after?.discardPile.length).toBe((before?.discardPile.length ?? 0) + 1);
    expect(code).toHaveLength(6);

    for (const bot of bots) bot.close();
  });

  it("rejects an action that reports a card value", async () => {
    const bots = await threeBots(false);
    const code = await seatThree(bots);

    bots[0].act({ type: "startGame" });
    await bots[0].waitFor(() => bots[0].view?.phase === "playing");
    const room = roomOf(code);
    expireDeadline(room);
    server.sweeper.tick(Date.now());
    await bots[0].waitFor(() => bots[0].view?.stepKind === "turnStart");

    const before = JSON.stringify(roomOf(code).state);

    bots[0].actRaw({ action: { type: "draw", rank: "7", value: 7 } });
    await bots[0].waitFor(() => bots[0].errors.length > 0);
    expect(bots[0].errors[0].code).toBe("INVALID_MESSAGE");
    expect(JSON.stringify(roomOf(code).state)).toBe(before);

    for (const bot of bots) bot.close();
  });

  it("returns field-level errors for impossible custom settings", async () => {
    const bots = await threeBots(false);
    const code = await seatThree(bots);

    bots[0].socket.emit("room:settings", {
      settings: { cardsPerPlayer: 20, deckCount: 1, preset: "custom" },
    });
    await bots[0].waitFor(() => bots[0].settingsErrors.length > 0);

    expect(bots[0].settingsErrors[0].field).toBe("pile");
    // The rejected settings never reach the room.
    expect(roomOf(code).settings.preset).toBe("normal");
    // Inline validation is not also reported as a generic game error.
    expect(bots[0].errors).toEqual([]);

    for (const bot of bots) bot.close();
  });

  it("rejects a move from a player whose turn it is not", async () => {
    const bots = await threeBots(false);
    const code = await seatThree(bots);

    bots[0].act({ type: "startGame" });
    await bots[0].waitFor(() => bots[0].view?.phase === "playing");
    expireDeadline(roomOf(code));
    server.sweeper.tick(Date.now());
    await bots[0].waitFor(() => bots[0].view?.stepKind === "turnStart");

    // Seat 1 tries to draw on seat 0's turn.
    bots[1].act({ type: "draw" });
    await bots[1].waitFor(() => bots[1].errors.length > 0);
    expect(bots[1].errors[0].code).toBe("NOT_YOUR_TURN");

    for (const bot of bots) bot.close();
  });
});

describe("reconnecting", () => {
  it("restores a seat from its seat token", async () => {
    const bots = await threeBots(false);
    const code = await seatThree(bots);
    const token = bots[1].seatToken;
    expect(token).toBeTruthy();

    bots[0].act({ type: "startGame" });
    await bots[0].waitFor(() => bots[0].view?.phase === "playing");

    // The player loses their connection and comes back.
    bots[1].close();
    await delay(50);
    expect(roomOf(code).players.find((player) => player.name === "Grace")?.connected).toBe(false);

    const returning = new Bot({ name: "Grace", url, autoPlay: false });
    await returning.connect();
    await returning.resume(code, token as string);
    await returning.waitFor(() => returning.view !== null);

    expect(returning.view?.phase).toBe("playing");
    expect(roomOf(code).players.find((player) => player.name === "Grace")?.connected).toBe(true);

    returning.close();
    for (const bot of bots) bot.close();
  });

  it("forfeits the seat of a player who leaves the table", async () => {
    const bots = await threeBots(false);
    const code = await seatThree(bots);

    bots[1].leave();
    await delay(50);

    expect(roomOf(code).players.map((player) => player.name)).toEqual(["Ada", "Alan"]);

    for (const bot of bots) bot.close();
  });

  it("forfeits a seat when the reconnect grace period runs out", async () => {
    const bots = await threeBots(false);
    const code = await seatThree(bots);

    bots[1].close();
    await delay(50);

    const room = roomOf(code);
    const grace = room.players.find((player) => player.name === "Grace");
    expect(grace?.connected).toBe(false);

    // Pretend the grace period has passed.
    if (grace && grace.disconnectedAt !== null) {
      grace.disconnectedAt = Date.now() - 61_000;
    }
    server.sweeper.tick(Date.now());

    expect(roomOf(code).players.map((player) => player.name)).toEqual(["Ada", "Alan"]);

    for (const bot of bots) bot.close();
  });

  it("deletes a room once its last seat's grace period expires", async () => {
    const bot = new Bot({ name: "Solo", url, autoPlay: false });
    await bot.connect();
    const code = await bot.createRoom();
    bot.close();
    await delay(50);

    const room = roomOf(code);
    const solo = room.players[0];
    if (solo.disconnectedAt !== null) {
      solo.disconnectedAt = Date.now() - 61_000;
    }
    server.sweeper.tick(Date.now());

    expect(server.rooms.get(code)).toBeUndefined();
  });
});

describe("abuse limits over sockets", () => {
  it("rate-limits a socket that floods messages", async () => {
    const limited = createGameServer({
      autoStart: false,
      rateLimit: { capacity: 3, refillPerSecond: 0.001 },
    });
    const limitedPort = await limited.listen(0);
    const bot = new Bot({
      name: "Flood",
      url: `http://localhost:${limitedPort}`,
      autoPlay: false,
    });
    try {
      await bot.connect();
      for (let index = 0; index < 5; index++) bot.socket.emit("ping", index);
      await bot.waitFor(() =>
        bot.errors.some((error) => error.code === "RATE_LIMITED"),
      );
      expect(bot.errors.some((error) => error.code === "RATE_LIMITED")).toBe(true);
    } finally {
      bot.close();
      await limited.close();
    }
  });
});

/* ------------------------------------------------------------------ */
/* Phase 7 — repeat attempts, ordering and reconnect progress         */
/* ------------------------------------------------------------------ */

describe("repeat match attempts over sockets", () => {
  async function manualMatchWindow() {
    const bots = await threeBots(false);
    const code = await seatThree(bots);
    bots[0].act({ type: "startGame" });
    await bots[0].waitFor(() => bots[0].view?.phase === "playing");
    const room = roomOf(code);
    const state = room.state;
    if (!state) throw new Error("no game state");
    let cardSeq = 0;
    const card = (id: string, rank: Rank, suit: Suit) => {
      cardSeq += 1;
      return { id, deck: 0, rank, suit, publicId: `k${cardSeq.toString(36)}t` };
    };
    state.step = { kind: "matchWindow", rank: "7", deadlineAt: Date.now() + 20_000 };
    state.matchDoneBy = [];
    state.matchAttempts = [];
    state.reveals = [];
    state.players[0].grid = [card("p0-blocker", "3", "H"), card("p0-match", "7", "S")];
    state.players[1].grid = [card("p1-color", "4", "H"), card("p1-spade", "9", "S")];
    state.players[2].grid = [card("p2-color", "4", "D"), card("p2-heart", "9", "H")];
    state.drawPile = [card("pen-1", "K", "C"), card("pen-2", "K", "D")];
    for (const player of state.players) {
      player.gridVersion = 0;
      player.peekTokens = 0;
      player.queenTokens = 0;
    }
    broadcastViews(server, code, Date.now());
    for (const bot of bots) {
      await bot.waitFor(() => bot.view?.stepKind === "matchWindow");
    }
    return { bots, code, room };
  }

  it("allows repeated wrong attempts with a private reveal and a penalty card each", async () => {
    const { bots, room } = await manualMatchWindow();
    const burner = bots[0];

    burner.act({ type: "burn", cardIndex: 0, gridVersion: 0 });
    await burner.waitFor(() => burner.view?.myMatch?.attempts === 1);
    expect(burner.view?.myMatch).toMatchObject({
      done: false,
      attempts: 1,
      correct: 0,
      wrong: 1,
      penalties: 1,
      last: "wrong",
    });
    expect(burner.view?.myGrid).toHaveLength(3);
    expect(burner.view?.myGridVersion).toBe(1);
    expect(burner.view?.canBurn).toBe(true);
    const wrong = burner.events.find((event) => event.type === "burned");
    expect(wrong).toMatchObject({
      type: "burned",
      playerId: burner.view?.youId,
      rank: null,
      correct: false,
      penalty: true,
    });
    // The burner gets the private reveal; the card id never reaches anyone.
    expect(burner.view?.myGrid[0].revealed?.rank).toBe("3");
    for (const other of [bots[1], bots[2]]) {
      expect(JSON.stringify(other.raw)).not.toContain("p0-blocker");
      expect(
        other.raw.some(
          (payload) =>
            typeof payload === "object" &&
            payload !== null &&
            "event" in payload &&
            (payload as { event: { type: string; rank?: unknown } }).event.type ===
              "burned" &&
            (payload as { event: { rank?: unknown } }).event.rank !== null,
        ),
      ).toBe(false);
    }

    // Still eligible: a second wrong tap is applied against the new grid.
    burner.act({ type: "burn", cardIndex: 0, gridVersion: 1 });
    await burner.waitFor(() => burner.view?.myMatch?.attempts === 2);
    expect(burner.view?.myMatch).toMatchObject({
      attempts: 2,
      wrong: 2,
      penalties: 2,
      done: false,
      last: "wrong",
    });
    expect(burner.view?.myGrid).toHaveLength(4);
    expect(burner.view?.myGridVersion).toBe(2);
    expect(room.state?.matchAttempts).toHaveLength(2);
    expect(room.state?.drawPile).toEqual([]);

    // "No match" is irreversible: the window now refuses another burn.
    burner.act({ type: "finishMatching" });
    await burner.waitFor(() => burner.view?.myMatch?.done === true);
    expect(burner.view?.canBurn).toBe(false);
    expect(burner.view?.canFinishMatching).toBe(false);
    burner.act({ type: "burn", cardIndex: 0, gridVersion: 2 });
    await burner.waitFor(() => burner.errors.length === 1);
    expect(burner.errors[0].code).toBe("NOT_ALLOWED");

    // The window stays open until every player is done.
    expect(room.state?.step.kind).toBe("matchWindow");
    expect(burner.view?.matchWindow?.done).toEqual([burner.view?.youId]);
    expect(burner.view?.matchWindow?.pending).toHaveLength(2);
    for (const other of [bots[1], bots[2]]) {
      other.act({ type: "finishMatching" });
    }
    await burner.waitFor(() => burner.view?.stepKind !== "matchWindow");
    expect(room.state?.matchDoneBy).toEqual([]);
    expect(room.state?.matchAttempts).toEqual([]);
    expect(room.state?.step.kind).not.toBe("matchWindow");

    for (const bot of bots) bot.close();
  });

  it("applies burns from two players independently in one window", async () => {
    const { bots, code, room } = await manualMatchWindow();
    const state = room.state;
    if (!state) throw new Error("no state");
    state.players[1].grid[0].rank = "7";
    broadcastViews(server, code, Date.now());
    await bots[1].waitFor(() => bots[1].view?.myGrid.length === 2);

    bots[0].act({ type: "burn", cardIndex: 1, gridVersion: 0 });
    bots[1].act({ type: "burn", cardIndex: 0, gridVersion: 0 });
    await bots[0].waitFor(() => bots[0].view?.myMatch?.attempts === 1);
    await bots[1].waitFor(() => bots[1].view?.myMatch?.attempts === 1);

    expect(room.state?.matchAttempts).toHaveLength(2);
    expect(room.state?.matchAttempts.map((entry) => entry.correct)).toEqual([
      true,
      true,
    ]);
    expect(room.state?.players[0].grid).toHaveLength(1);
    expect(room.state?.players[1].grid).toHaveLength(1);
    // Both remain eligible — a correct burn never resolves the window.
    expect(bots[0].view?.canBurn).toBe(true);
    expect(bots[1].view?.canBurn).toBe(true);
    expect(bots[0].view?.matchWindow?.pending).toHaveLength(3);

    for (const bot of bots) bot.close();
  });

  it("refuses a rapid second burn from one socket with STALE_VIEW", async () => {
    const { bots, code, room } = await manualMatchWindow();
    const burner = bots[0];
    const state = room.state;
    if (!state) throw new Error("no state");
    state.players[0].grid[0].rank = "7";
    state.players[0].grid[1].rank = "7";
    state.players[0].gridVersion = 0;
    broadcastViews(server, code, Date.now());
    await burner.waitFor(() => burner.view?.myGrid.length === 2);

    // Two taps queued against the same view: the first burns index 0, the
    // second is refused because the grid shifted underneath it.
    burner.act({ type: "burn", cardIndex: 0, gridVersion: 0 });
    burner.act({ type: "burn", cardIndex: 0, gridVersion: 0 });
    await burner.waitFor(() => burner.errors.length === 1);
    expect(burner.errors[0].code).toBe("STALE_VIEW");
    expect(room.state?.matchAttempts).toHaveLength(1);
    expect(room.state?.players[0].grid.map((entry) => entry.rank)).toEqual(["7"]);
    expect(room.state?.players[0].gridVersion).toBe(1);
    await burner.waitFor(() => burner.view?.myGrid.length === 1);
    expect(burner.view?.myGridVersion).toBe(1);

    for (const bot of bots) bot.close();
  });

  it("settles an expired deadline before refusing the late action", async () => {
    const { bots, room } = await manualMatchWindow();
    const burner = bots[0];
    const state = room.state;
    if (!state) throw new Error("no state");
    // Expire the window, then send a burn in the same turn as the timeout.
    state.step = { kind: "matchWindow", rank: "7", deadlineAt: Date.now() - 1 };
    const beforeTurn = burner.view?.turnPlayerId;
    burner.act({ type: "burn", cardIndex: 0, gridVersion: 0 });
    await burner.waitFor(() => burner.errors.length === 1);
    expect(burner.errors[0].code).toBe("WRONG_PHASE");
    // The timeout outcome (closing the window and advancing the turn) was
    // applied and broadcast before the refusal.
    expect(room.state?.step.kind).not.toBe("matchWindow");
    expect(JSON.stringify(burner.raw)).toContain("matchWindowClosed");
    const rawTypes = burner.raw.map((payload) => {
      if (typeof payload !== "object" || payload === null) return null;
      const record = payload as Record<string, unknown>;
      if (record.event && typeof record.event === "object") {
        return `event:${(record.event as { type?: string }).type}`;
      }
      if (typeof record.code === "string") return `error:${record.code}`;
      return null;
    });
    const closedAt = rawTypes.indexOf("event:matchWindowClosed");
    const refusedAt = rawTypes.indexOf("error:WRONG_PHASE");
    expect(closedAt).toBeGreaterThanOrEqual(0);
    expect(refusedAt).toBeGreaterThan(closedAt);
    await burner.waitFor(() => burner.view?.stepKind !== "matchWindow");
    expect(room.state?.step.kind).not.toBe("matchWindow");
    expect(beforeTurn).toBeDefined();

    for (const bot of bots) bot.close();
  });

  it("shows the current progress to a player who reconnects mid-window", async () => {
    const { bots, code } = await manualMatchWindow();
    // One player finishes matching while another is momentarily offline.
    bots[1].act({ type: "finishMatching" });
    await bots[0].waitFor(
      () => (bots[0].view?.matchWindow?.done.length ?? 0) === 1,
    );
    const graceToken = bots[2].seatToken;
    if (!graceToken) throw new Error("no seat token");
    bots[2].close();
    await bots[0].waitFor(
      () =>
        roomOf(code).players.find((player) => player.name === "Alan")
          ?.connected === false,
    );
    // Reconnect before the sweeper can auto-finish the offline seat.
    const returning = new Bot({ name: "Alan", url, autoPlay: false });
    await returning.connect();
    await returning.resume(code, graceToken);
    await returning.waitFor(() => returning.view?.stepKind === "matchWindow");

    const view = returning.view;
    expect(view?.matchWindow?.done).toEqual([bots[1].view?.youId]);
    expect(view?.matchWindow?.pending).toHaveLength(2);
    expect(view?.myMatch?.done).toBe(false);
    expect(view?.canBurn).toBe(true);
    expect(view?.canFinishMatching).toBe(true);
    expect(view?.myGridVersion).toBe(0);

    returning.close();
    for (const bot of [bots[0], bots[1]]) bot.close();
  });
});
