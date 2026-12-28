/**
 * Per-connection token bucket. Protects the game server from message floods
 * (room creation, joins, action spam) without affecting normal play: a human
 * cannot send more than a few actions per second, while a script gets cut off
 * once the burst is spent.
 */

export interface RateLimitOptions {
  /** Maximum burst of messages allowed at once. */
  capacity: number;
  /** Tokens replenished per second. */
  refillPerSecond: number;
}

export const DEFAULT_RATE_LIMIT: RateLimitOptions = {
  capacity: 120,
  refillPerSecond: 30,
};

export class TokenBucket {
  private tokens: number;
  private last: number;

  constructor(
    private readonly options: RateLimitOptions,
    now: number = Date.now(),
  ) {
    this.tokens = options.capacity;
    this.last = now;
  }

  /** Consumes one token. Returns false when the caller should be refused. */
  take(now: number = Date.now()): boolean {
    const elapsed = Math.max(0, now - this.last) / 1000;
    this.last = now;
    this.tokens = Math.min(
      this.options.capacity,
      this.tokens + elapsed * this.options.refillPerSecond,
    );
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}
