import { createGameServer } from "./app";
import { DEFAULT_GAME_SERVER_PORT, NEXT_ORIGIN } from "../lib/env";

/**
 * Bootstrap for the standalone game server process.
 *
 * The Next.js app is the frontend only; all game state lives in this
 * process's memory.
 */

function listenPort(): number {
  // Hosting platforms (Render, Railway, ...) inject PORT; GAME_SERVER_PORT
  // wins when explicitly configured.
  const raw = process.env.GAME_SERVER_PORT ?? process.env.PORT;
  if (!raw) return DEFAULT_GAME_SERVER_PORT;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    return DEFAULT_GAME_SERVER_PORT;
  }
  return parsed;
}

function corsOrigins(): string[] {
  const origins = new Set<string>([NEXT_ORIGIN]);
  // Extra allowed origins (comma-separated), e.g. Vercel preview URLs.
  for (const entry of (process.env.GAME_SERVER_ORIGINS ?? "").split(",")) {
    const origin = entry.trim();
    if (origin) origins.add(origin);
  }
  if (process.env.NODE_ENV !== "production") {
    origins.add("http://localhost:3000");
    origins.add("http://127.0.0.1:3000");
    origins.add("http://localhost:3001");
  }
  return [...origins];
}

function maxRooms(): number | undefined {
  const raw = process.env.GAME_SERVER_MAX_ROOMS;
  if (!raw) return undefined;
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

const port = listenPort();
const secret = process.env.SEAT_TOKEN_SECRET;
const isProduction = process.env.NODE_ENV === "production";
const hasExplicitOrigin = Boolean(process.env.NEXT_PUBLIC_ORIGIN);

if (isProduction) {
  if (!secret) {
    console.warn(
      "[game-server] SEAT_TOKEN_SECRET is not set; using a random per-process secret.",
    );
  }
  if (!hasExplicitOrigin) {
    console.warn(
      "[game-server] NEXT_PUBLIC_ORIGIN is not set; the CORS allowlist is still http://localhost:3000.",
    );
  }
}

const server = createGameServer({
  port,
  secret,
  corsOrigin: corsOrigins(),
  maxRooms: maxRooms(),
});

server
  .listen(port)
  .then((bound) => {
    console.log(`[game-server] listening on port ${bound}`);
  })
  .catch((error: unknown) => {
    console.error("[game-server] failed to start", error);
    process.exit(1);
  });

let shuttingDown = false;

function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[game-server] ${signal} received, shutting down`);
  server
    .close()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
