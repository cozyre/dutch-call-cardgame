import type { Server } from "socket.io";
import type { RoomManager } from "./rooms";
import type { SessionRegistry } from "./session";
import { settleRoomState } from "./transport";

/**
 * The deadline sweeper (plan §7).
 *
 * One interval drives every server-enforced clock in the game:
 *  - the 30 s draw decision, 20 s match window, setup peek and ability windows
 *    (delegated to the engine's `applyTimeout`)
 *  - the 8 s reveal window (expired reveals are pruned and the view is
 *    re-projected, so a client never keeps a value past its deadline)
 *  - the 60 s reconnect grace (an unrecovered seat is forfeited)
 *
 * The sweeper is the only place where wall-clock time enters the game. Action
 * handling calls the same `settleRoomState` helper first, so a late action can
 * never beat a deadline between sweeps.
 */

export const DEFAULT_SWEEP_INTERVAL_MS = 500;
export const RECONNECT_GRACE_MS = 60_000;

export interface SweeperContext {
  io: Server;
  rooms: RoomManager;
  sessions: SessionRegistry;
}

export interface SweeperOptions {
  reconnectGraceMs?: number;
  intervalMs?: number;
}

export class DeadlineSweeper {
  private timer: NodeJS.Timeout | null = null;
  private readonly graceMs: number;
  private readonly intervalMs: number;

  constructor(
    private readonly ctx: SweeperContext,
    options: SweeperOptions = {},
  ) {
    this.graceMs = options.reconnectGraceMs ?? RECONNECT_GRACE_MS;
    this.intervalMs = options.intervalMs ?? DEFAULT_SWEEP_INTERVAL_MS;
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.tick(Date.now());
    }, this.intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  /**
   * One sweep. Returns `true` when the world changed (so a caller can
   * assert on it in tests).
   */
  tick(now: number): boolean {
    let changed = false;
    for (const room of this.ctx.rooms.all()) {
      changed = this.forfeitExpiredSeats(room, now) || changed;
      // Forfeiting the last player deletes the room; nothing left to sweep.
      if (!this.ctx.rooms.get(room.code)) continue;
      changed = this.sweepRoom(room, now) || changed;
    }
    return changed;
  }

  /** A disconnected seat that never came back is forfeited. */
  private forfeitExpiredSeats(room: ReturnType<RoomManager["get"]> & object, now: number): boolean {
    const expired = room.players.filter((player) =>
      this.ctx.rooms.isGraceExpired(room, player, now, this.graceMs),
    );
    if (expired.length === 0) return false;
    for (const player of expired) {
      this.ctx.rooms.forfeit(room.code, player.id);
    }
    return true;
  }

  /** Prunes expired reveals and applies the engine's timeout rules. */
  private sweepRoom(room: ReturnType<RoomManager["get"]> & object, now: number): boolean {
    if (!room.state) return false;
    return settleRoomState(this.ctx, room, now);
  }
}
