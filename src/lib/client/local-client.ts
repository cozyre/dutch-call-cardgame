import { applyAction, applyTimeout, createLobbyState, pruneExpiredReveals } from "@/game/engine";
import { MAX_PLAYERS, MIN_PLAYERS, validateCustomSettings } from "@/game/difficulty";
import { projectView } from "@/game/view";
import { normaliseRoomCode } from "@/lib/format";
import type {
  Action,
  GameEvent,
  GameSettings,
  GameState,
  GameView,
  PlayerState,
} from "@/game/types";
import type { SettingsError } from "@/game/difficulty";
import { LOCAL_SELF_NAME } from "@/i18n/messages";
import type { LobbyView } from "@/server/protocol";
import {
  createBotMemory,
  decideBotAction,
  noteBotAction,
  resetBotMemory,
  type BotMemory,
} from "./bot-policy";
import type {
  ConnectionStatus,
  GameClient,
  GameError,
  RoomSession,
  Unsubscribe,
} from "./game-client";

/**
 * The dev client (plan §9): an in-process `GameState` driven by the same
 * pure engine the server uses — `applyAction`, `applyTimeout`,
 * `projectView` — so the whole board is playable in one browser tab.
 *
 * Anti-cheat rules still apply here:
 * - the simulated opponents act **only** on `projectView(state, bot)` —
 *   they never read the truth state, so a bot can only burn a card it has
 *   legitimately seen (its projection or a memory of something it saw);
 * - the UI is served the viewer's projection, exactly like the server does.
 *
 * This is a development harness only — production always uses
 * `SocketGameClient`. Opt in per tab with `?local=1` in the room URL.
 */

const SWEEP_INTERVAL_MS = 250;
/** The human seat id in this client; bots never wait past their hold on it. */
const HUMAN_ID = "you";

/** Practice tables hold between 3 and 6 seats: you plus 2–5 bots. */
export const MIN_BOTS = 2;
export const MAX_BOTS = 5;
const DEFAULT_BOT_COUNT = 3;
/** Name pool for practice seats, in join order. */
const BOT_NAME_POOL = ["Maya", "Jonas", "Priya", "Sanne", "Bram"];

/** The largest bot count the current settings allow (3–6 seats). */
export function maxBotsForSettings(settings: GameSettings): number {
  for (let bots = MAX_BOTS; bots >= MIN_BOTS; bots--) {
    if (
      validateCustomSettings(
        settings.cardsPerPlayer,
        settings.deckCount,
        bots + 1,
      ).ok
    ) {
      return bots;
    }
  }
  return MIN_BOTS;
}

type Listener<T> = (value: T) => void;

export interface LocalGameClientOptions {
  /** Seed for the shuffled deal. Defaults to a fresh seed per room. */
  seed?: number;
  /** Clock override for tests; defaults to the real clock. */
  now?: () => number;
  /** Opponent name pool (defaults to the design's trio plus two seats). */
  opponents?: string[];
  /** Initial number of bots (defaults to 3). */
  botCount?: number;
  /**
   * `resumeRoom` starts a fresh game immediately (the one-URL dev harness:
   * open `/room/DEV01?local=1` and you are at the table). Default true.
   */
  autoStart?: boolean;
  /** Whether the simulated opponents play automatically. Default true. */
  autoPlay?: boolean;
}

export class LocalGameClient implements GameClient {
  private readonly lobbyListeners = new Set<Listener<LobbyView>>();
  private readonly viewListeners = new Set<Listener<GameView>>();
  private readonly eventListeners = new Set<Listener<GameEvent>>();
  private readonly errorListeners = new Set<Listener<GameError>>();
  private readonly settingsErrorListeners = new Set<Listener<SettingsError[]>>();
  private readonly statusListeners = new Set<Listener<ConnectionStatus>>();

  private bots: BotMemory[];
  private readonly botPool: string[];
  private readonly autoStart: boolean;
  private readonly autoPlay: boolean;
  private readonly clock: () => number;
  private nextSeed: number;

  private state: GameState | null = null;
  private code: string | null = null;
  private seatToken: string | null = null;
  private youName = LOCAL_SELF_NAME;
  private lastLobby: LobbyView | null = null;
  private lastView: GameView | null = null;
  private status: ConnectionStatus = "disconnected";
  private sweeper: ReturnType<typeof setInterval> | null = null;

  constructor(options: LocalGameClientOptions = {}) {
    this.clock = options.now ?? (() => Date.now());
    this.autoStart = options.autoStart ?? true;
    this.autoPlay = options.autoPlay ?? true;
    this.nextSeed = options.seed ?? (Date.now() & 0x7fffffff);
    const pool = options.opponents ?? BOT_NAME_POOL;
    this.botPool = Array.from({ length: MAX_BOTS }, (_, index) =>
      pool[index] ?? BOT_NAME_POOL[index % BOT_NAME_POOL.length]!,
    );
    const initialCount = clampBotCount(options.botCount ?? DEFAULT_BOT_COUNT);
    this.bots = this.buildBots(initialCount);
  }

  /* ---------------------------------------------------------------- */
  /* connection                                                        */
  /* ---------------------------------------------------------------- */

  connect(): void {
    this.setStatus("connected");
    if (!this.sweeper) {
      this.sweeper = setInterval(() => this.sweep(), SWEEP_INTERVAL_MS);
    }
  }

  disconnect(): void {
    if (this.sweeper) {
      clearInterval(this.sweeper);
      this.sweeper = null;
    }
    this.setStatus("disconnected");
  }

  onStatus(cb: Listener<ConnectionStatus>): Unsubscribe {
    this.statusListeners.add(cb);
    cb(this.status);
    return () => this.statusListeners.delete(cb);
  }

  private setStatus(status: ConnectionStatus): void {
    this.status = status;
    for (const listener of this.statusListeners) listener(status);
  }

  /* ---------------------------------------------------------------- */
  /* room membership                                                   */
  /* ---------------------------------------------------------------- */

  async createRoom(name: string, settings?: GameSettings): Promise<RoomSession> {
    this.youName = name.trim() || LOCAL_SELF_NAME;
    this.openRoom(this.randomCode(), settings);
    return this.session();
  }

  async joinRoom(code: string, name: string): Promise<RoomSession> {
    this.youName = name.trim() || LOCAL_SELF_NAME;
    this.openRoom(normaliseCode(code), undefined);
    return this.session();
  }

  /**
   * Dev harness entry: resuming an unknown code seats you with three
   * simulated opponents and (by default) deals a fresh game immediately.
   */
  async resumeRoom(code: string, _seatToken: string): Promise<RoomSession> {
    if (this.code === normaliseCode(code) && this.state) {
      this.broadcastLobby();
      this.broadcastView();
      return this.session();
    }
    if (this.autoStart) {
      this.startFreshGame(normaliseCode(code));
      return this.session();
    }
    this.youName = LOCAL_SELF_NAME;
    this.openRoom(normaliseCode(code), undefined);
    return this.session();
  }

  updateSettings(settings: GameSettings): void {
    const state = this.state;
    if (!state || state.phase !== "lobby") {
      this.pushError({
        code: "WRONG_PHASE",
        message: "Settings can only change in the lobby.",
      });
      return;
    }
    const validation = validateCustomSettings(
      settings.cardsPerPlayer,
      settings.deckCount,
      state.players.length,
    );
    if (!validation.ok) {
      for (const listener of this.settingsErrorListeners) listener(validation.errors);
      return;
    }
    this.state = { ...state, settings };
    this.broadcastLobby();
  }

  /**
   * Practice only: add or remove bots in the lobby. The table must stay
   * inside the game's 3–6 seat restriction, and the current settings must
   * still leave enough centre-pile cards for every seat.
   */
  setBotCount(count: number): void {
    const state = this.state;
    if (!state || state.phase !== "lobby") {
      this.pushError({
        code: "WRONG_PHASE",
        message: "Bots can only be changed in the lobby.",
      });
      return;
    }
    if (!Number.isInteger(count) || count < MIN_BOTS || count > MAX_BOTS) {
      this.pushError({
        code: "NOT_ALLOWED",
        message: `A practice table needs ${MIN_BOTS} to ${MAX_BOTS} bots.`,
      });
      return;
    }
    if (count === this.bots.length) return;

    const validation = validateCustomSettings(
      state.settings.cardsPerPlayer,
      state.settings.deckCount,
      count + 1,
    );
    if (!validation.ok) {
      for (const listener of this.settingsErrorListeners) listener(validation.errors);
      return;
    }

    this.bots = this.buildBots(count);
    const you = state.players.find((player) => player.id === "you");
    if (!you) return;
    const players: PlayerState[] = [
      { ...you, seat: 0, isHost: true },
      ...this.botSeats(you.name),
    ];
    this.state = createLobbyState(state.settings, players, this.takeSeed());
    for (const listener of this.settingsErrorListeners) listener([]);
    this.broadcastLobby();
    this.broadcastView();
  }

  leaveRoom(): void {
    this.state = null;
    this.code = null;
    this.seatToken = null;
    this.lastLobby = null;
    this.lastView = null;
  }

  /**
   * Host-only "Play again" (plan §10): re-deal the same room. In this
   * harness "you" is always the host (openRoom seats you as host), so the
   * real transport's host check never bites here — only the phase does.
   * The re-deal keeps every seat and the room's settings but takes a fresh
   * seed, exactly like the server's `room:rematch`.
   */
  rematch(): void {
    const state = this.state;
    if (!state || state.phase !== "over") {
      this.pushError({
        code: "WRONG_PHASE",
        message: "The current game is still in play.",
      });
      return;
    }
    this.startFreshGame(this.code ?? "", state.settings);
  }

  /* ---------------------------------------------------------------- */
  /* actions                                                           */
  /* ---------------------------------------------------------------- */

  send(action: Action): void {
    const state = this.state;
    if (!state) {
      this.pushError({ code: "NO_ROOM", message: "You are not in a room." });
      return;
    }
    const result = applyAction(state, action, "you", { now: this.clock() });
    if (!result.ok) {
      this.pushError({ code: result.error.code, message: result.error.message });
      return;
    }
    this.state = result.state;
    this.emitEvents(result.events);
    this.runBots();
    this.broadcastView();
    this.broadcastLobby();
  }

  getSeat(): RoomSession | null {
    return this.seatToken && this.code ? { code: this.code, seatToken: this.seatToken } : null;
  }

  getCachedLobby(): LobbyView | null {
    return this.lastLobby;
  }

  getCachedView(): GameView | null {
    return this.lastView;
  }

  /* ---------------------------------------------------------------- */
  /* subscriptions                                                     */
  /* ---------------------------------------------------------------- */

  onLobby(cb: Listener<LobbyView>): Unsubscribe {
    this.lobbyListeners.add(cb);
    if (this.lastLobby) cb(this.lastLobby);
    return () => this.lobbyListeners.delete(cb);
  }

  onView(cb: Listener<GameView>): Unsubscribe {
    this.viewListeners.add(cb);
    if (this.lastView) cb(this.lastView);
    return () => this.viewListeners.delete(cb);
  }

  onEvent(cb: Listener<GameEvent>): Unsubscribe {
    this.eventListeners.add(cb);
    return () => this.eventListeners.delete(cb);
  }

  onError(cb: Listener<GameError>): Unsubscribe {
    this.errorListeners.add(cb);
    return () => this.errorListeners.delete(cb);
  }

  onSettingsError(cb: Listener<SettingsError[]>): Unsubscribe {
    this.settingsErrorListeners.add(cb);
    return () => this.settingsErrorListeners.delete(cb);
  }

  /* ---------------------------------------------------------------- */
  /* internals — state machine                                         */
  /* ---------------------------------------------------------------- */

  /** Fresh room with the player plus the configured number of bots. */
  private openRoom(code: string, settings: GameSettings | undefined): void {
    const human: PlayerState = {
      id: "you",
      name: this.youName,
      seat: 0,
      isHost: true,
      connected: true,
      grid: [],
      gridVersion: 0,
      peekTokens: 0,
      queenTokens: 0,
      disconnectedAt: null,
    };
    const players: PlayerState[] = [human, ...this.botSeats(human.name)];
    this.state = createLobbyState(
      settings ?? { cardsPerPlayer: 6, deckCount: 1, preset: "normal" },
      players,
      this.takeSeed(),
    );
    this.code = code;
    this.seatToken = "local-dev-seat";
    this.resetBots();
    this.broadcastLobby();
    this.broadcastView();
  }

  /**
   * Deals and starts immediately. Called by the `?local=1` one-URL harness
   * (default settings) and by `rematch` (the current room's settings —
   * plan §10: same seats, same settings, fresh deal).
   */
  private startFreshGame(code: string, settings?: GameSettings): void {
    this.openRoom(code, settings);
    const state = this.state;
    if (!state) return;
    const started = applyAction(state, { type: "startGame" }, "you", { now: this.clock() });
    if (!started.ok) return;
    this.state = started.state;
    this.emitEvents(started.events);
    this.runBots();
    this.broadcastView();
    this.broadcastLobby();
  }

  /**
   * Runs the simulated opponents until nobody can act. Every decision is
   * made against `projectView(state, botId, now)` — the bot never touches
   * the truth state.
   */
  private runBots(): boolean {
    let acted = false;
    let guard = 0;
    for (;;) {
      if (guard++ > 64) return acted; // never loop forever on a stuck step
      if (!this.stepBots()) return acted;
      acted = true;
    }
  }

  private stepBots(): boolean {
    const state = this.state;
    if (!state || state.phase === "lobby") return false;
    if (!this.autoPlay) return false;
    const now = this.clock();
    for (const bot of this.bots) {
      const view = projectView(state, bot.id, now);
      const action = decideBotAction(bot, view, now, {
        humanIds: [HUMAN_ID],
      });
      if (!action) continue;
      const result = applyAction(state, action, bot.id, { now });
      if (result.ok) {
        const after = result.state.players.find((player) => player.id === bot.id);
        if (after) {
          const correctBurn =
            action.type === "burn" &&
            result.events.some(
              (event) =>
                event.type === "burned" &&
                event.playerId === bot.id &&
                event.correct,
            );
          noteBotAction(bot, action, after.gridVersion, correctBurn);
        }
        this.state = result.state;
        this.emitEvents(result.events);
        return true;
      }
      // A refusal is fine: the bot acted on a stale view. Reset its
      // one-shot guard so a later step can still be acted on.
      bot.actedStepKey = null;
    }
    return false;
  }

  private buildBots(count: number): BotMemory[] {
    return Array.from({ length: count }, (_, index) =>
      createBotMemory(
        `bot-${index}`,
        this.botPool[index] ?? BOT_NAME_POOL[index % BOT_NAME_POOL.length]!,
      ),
    );
  }

  private resetBots(): void {
    for (const bot of this.bots) resetBotMemory(bot);
  }

  /* ---------------------------------------------------------------- */
  /* internals — timers                                                */
  /* ---------------------------------------------------------------- */

  /**
   * The in-process sweeper: executes server-side timeouts (the client never
   * decides game state) and refreshes the projection when a reveal expires.
   * Runs on an interval in dev; public so tests can drive the clock.
   */
  sweep(): void {
    const state = this.state;
    if (!state || state.phase !== "playing") return;
    const now = this.clock();
    let changed = false;

    const timedOut = applyTimeout(state, now);
    if (timedOut && timedOut.ok) {
      this.state = timedOut.state;
      this.emitEvents(timedOut.events);
      changed = true;
    } else {
      const expired = state.reveals.some((reveal) => reveal.until <= now);
      if (expired) {
        this.state = pruneExpiredReveals(state, now);
        changed = true;
      }
    }

    // Tick the bots too: a held bot decision (the match window's short
    // "No match" wait) lands here without waiting for a human action or the
    // full step deadline.
    if (this.runBots()) changed = true;

    if (changed) this.broadcastView();
  }

  /* ---------------------------------------------------------------- */
  /* internals — projections                                           */
  /* ---------------------------------------------------------------- */

  private broadcastView(): void {
    const state = this.state;
    if (!state) return;
    this.lastView = projectView(state, "you", this.clock());
    for (const listener of this.viewListeners) listener(this.lastView);
  }

  private broadcastLobby(): void {
    const state = this.state;
    if (!state) return;
    const lobby: LobbyView = {
      code: this.code ?? "",
      players: state.players.map((player) => ({
        id: player.id,
        name: player.name,
        seat: player.seat,
        isHost: player.isHost,
        connected: player.connected,
      })),
      settings: state.settings,
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS,
      canStart:
        state.players.length >= MIN_PLAYERS &&
        state.players.length <= MAX_PLAYERS,
      canConfigure: state.phase === "lobby",
      hostId: state.players.find((player) => player.isHost)?.id ?? null,
      youId: "you",
    };
    this.lastLobby = lobby;
    for (const listener of this.lobbyListeners) listener(lobby);
  }

  private emitEvents(events: GameEvent[]): void {
    for (const event of events) {
      for (const listener of this.eventListeners) listener(event);
    }
  }

  private pushError(error: GameError): void {
    for (const listener of this.errorListeners) listener(error);
  }

  private session(): RoomSession {
    return { code: this.code ?? "", seatToken: this.seatToken ?? "local-dev-seat" };
  }

  /**
   * Seat the simulated opponents without colliding with the human's chosen
   * name (the server refuses duplicate names case-insensitively). The
   * human's name is stored raw — a collision renames the bot, never the
   * human, and no translated word is stored in game state.
   */
  private botSeats(humanName: string): PlayerState[] {
    const taken = new Set([humanName.toLowerCase()]);
    return this.bots.map((bot, index) => {
      const base = this.botPool[index] ?? bot.name;
      let name = base;
      let suffix = 2;
      while (taken.has(name.toLowerCase())) {
        name = `${base} ${suffix}`;
        suffix += 1;
      }
      taken.add(name.toLowerCase());
      return {
        id: bot.id,
        name,
        seat: index + 1,
        isHost: false,
        connected: true,
        grid: [],
        gridVersion: 0,
        peekTokens: 0,
        queenTokens: 0,
        disconnectedAt: null,
      };
    });
  }

  private randomCode(): string {
    const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    return code;
  }

  private takeSeed(): number {
    const seed = this.nextSeed;
    this.nextSeed = (this.nextSeed * 1_664_525 + 1_013_904_223) >>> 0;
    return seed;
  }
}

function normaliseCode(code: string): string {
  return normaliseRoomCode(code) || "LOCAL1";
}

function clampBotCount(count: number): number {
  if (!Number.isInteger(count)) return DEFAULT_BOT_COUNT;
  return Math.min(MAX_BOTS, Math.max(MIN_BOTS, count));
}

let singleton: LocalGameClient | null = null;

/** The tab's shared dev client. Select it with `?local=1` in the room URL. */
export function getLocalGameClient(): LocalGameClient {
  if (!singleton) singleton = new LocalGameClient();
  return singleton;
}
