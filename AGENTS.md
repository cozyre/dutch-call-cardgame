# AGENTS.md

## Project & stack
Web adaptation of "Dutch Call": real-time multiplayer (3–6 players), server-authoritative, no accounts.
- **Frontend:** Next.js 16 (App Router), React 19, TypeScript strict, Tailwind v4, `next-intl` (`messages/{en,id,zh}.json`), `motion` 15. Deployed to Vercel.
- **Game server:** Socket.io process (`src/server/**`) holding rooms and timers. Deployed separately via Docker.
- **Art & tests:** In-repo SVG card art; `vitest` + engine/socket harnesses.
- **Docs:** `docs/Dutch_Call_PRD.md` (rules/scoring; exception: match window is 20 s per A17), `docs/IMPLEMENTATION_PLAN.md` (frozen v1 architecture & §4 contracts), `docs/handover_task.md` (post-v1 changelog & notes — append a dated entry after every change), `docs/language.md` (i18n).

## Commands
- `npm run dev` — Next on `:3000` + game server on `:3001` (`dev:web` / `dev:server` individually)
- `npm run test` / `npm run test:watch` — Vitest
- `npm run lint` / `npx tsc --noEmit` / `npm run build` — lint, typecheck, production build
- `npm run bench` — plays 1000 pure-engine games, checks invariants
- `npm run sim` — plays headless games over real sockets, checks for leaks

## Architecture
- `src/game/**` — pure, transport-agnostic engine (`types`, `errors`, `rng`, `deck`, `values`, `difficulty`, `engine`, `abilities`, `scoring`, `view`, `roster`, `testkit`). **No `Date.now()`, `Math.random()`, or I/O** (ESLint enforced).
- `src/server/**` — authoritative server: `protocol.ts` (strict zod schemas), `session.ts` (HMAC seat tokens), `rooms.ts` (`RoomManager`), `transport.ts` (Socket.io adapter + per-socket `game:view`), `timers.ts` (`DeadlineSweeper`: 30 s decision/ability, 20 s match, 8 s reveal, 60 s reconnect grace), `app.ts`, `index.ts`, `bots.ts`.
- `src/lib/client/**` — `SocketGameClient` (pending queue, token resume), `LocalGameClient` (in-process `/practice` and `?local=1`; 2–5 bots via `bot-policy.ts`, strictly never joins real rooms), `bot-policy.ts` (legitimate memory reconciled by `gridVersion`).
- `src/components/card/**` — shared `<Card>`, `CardFace`/`CardBack` (`fluid` fill mode), `card-motion.ts` (all card timings/springs).
- `src/components/game/**` — `GameBoard` (orchestrator; mounts `DrawnCardFocus`, `CardFlightsLayer`, `TableAnnouncement` outside the step-keyed `GameSurface` and holds lifted `pendingView`), `PlayerGrid`, `OpponentRail`, `CenterPiles`, `StatusStrip`, `MatchBanner`, `DrawnCardFocus`, `CardFlights`, `CardImpacts`, `GameHeader`, `GameMenu`, `ToastStack`, `ActivityDrawer`, `DutchCallDialog`, `ConnectionBanner`, `ResultsScreen`, `game-ui.ts`, `use-now.ts`.
- `src/components/{home,lobby,help,ui,i18n,room,dev}/**` — Home, `/room/[code]` lobby, `/practice`, shared native `<dialog>` How-to-Play, `/dev/cards` motion lab (available in production builds, `noindex`).
- `src/i18n/**` + `messages/{en,id,zh}.json` — keep all three locales and `Messages` types in sync when adding copy.

## Rules & security invariants
- **Server-authoritative:** clients never self-report card values; `protocol.ts` rejects extra fields. Only peeked cards may be known by a client.
- **Anti-cheat boundary (`projectView`):** opponents' grids are count-only; draw pile is never projected. `activePeeks` is slot metadata only (`who`, `slot`, `until`, `kind`) — never card id, rank, suit, or value.
- **Opaque card IDs:** `publicId` / `cardId` are minted from the game RNG after shuffle (never from rank/suit/deck) and never projected for hidden cards. React `key` and Motion `layoutId` always use `cardId`, never the grid index.
- **Reveals bind to the card, not the slot.** Replacing a slot (queen swap, swap-draw) drops its reveal. Client peek display is ~3 s; never retain a value past the server's 8 s reveal window.
- **Wrong burns disclose nothing publicly:** card returns face down, `burned.rank` is `null`, no flight/impact/trail. Only the burner receives a private `wrongMatch` reveal in `myGrid` plus one penalty card while the pile is non-empty (`burned.penalty`).
- **Match window:** unlimited repeat burn attempts (no cap/cooldown); wrong guesses do not resolve the player. Only `finishMatching` ("No match", irreversible) or `reason: "system"` auto-done (disconnected/forfeited) adds to `matchDoneBy`. Window closes early only when every player is in `matchDoneBy`, otherwise on the 20 s timeout. Penalty draws are secretly capped at `MAX_PENALTIES_PER_WINDOW = 6` per player per window (beyond it: private reveal, `penalty: false`) — never expose the cap in `GameView` or copy.
- **Stale-view guard:** `gridVersion` (`myGridVersion`) is monotonic per player and bumped on every grid change (burns, penalties, `swapDrawn`, both sides of queen swap). `burn` and `swapDrawn` carry `gridVersion` and refuse mismatches with `STALE_VIEW`. Protocol indices are bounded by `MAX_GRID_CARDS = 156`.
- **Ordering:** `transport.ts` settles expired deadlines before applying actions (`settleRoomState`), applies same-socket actions in arrival order (burns atomic), and emits `gameStarted` before `broadcastViews` on `startGame` / `room:rematch` so deal animations hide cards from frame 1.
- **Queen swap:** any two distinct cards (own+other, two others, or two in one grid).
- **Scoring & setup:** red King = 13, black King = 0, J/Q = 10, numbers = face value; lowest wins. Standard 52-card deck, no jokers. Difficulty presets range Easy (4 cards / 1 deck) to Memorizer (12 / 3), plus Custom. Name-only join.
- **Rematch:** host-only `room:rematch` deals immediately with same seats/settings and a fresh seed, clearing `pendingForfeits`.

## Motion & card flights
- Wrap board/lab roots in `<MotionConfig reducedMotion="user">`. All card timings/springs live in `src/components/card/card-motion.ts`.
- `<Card>`: outer Motion wrapper owns `layout`/`layoutId`, lift, and stable overlay button; inner element owns 3D flip (`face: null` mounts back only).
- **Draw & focus:** `DrawnCardFocus` runs at `GameBoard` level, computes size via `card-focus-geometry.ts`, reports `onFocusRect` for timeout discards, and locks inputs during entrance (`pendingDrawView`) and pending actions.
- **Serial flight queue:** `CardFlights` (`useCardFlights` + `CardFlightsLayer`) subscribes to `client.onEvent`, maps events in `card-flight-specs.ts`, resolves anchors in `card-flight-dom.ts` (`useLayoutEffect` + 1 rAF retry; single-use pre-action snapshots for own swap/burn), and queues batches serially in `card-flight-queue.ts`. While `landings.busy`, hold game inputs and lab triggers.
- **Landing effects & holds:** `CardImpacts` (`card-impact.ts`) lives outside the flight queue (correct burn: green trail + wave + glow hold + `"Correct"` + discard bump; penalty: red trail + 3-pulse glow + `"+1 card"`). `useOwnGridHolds` reserves a burned slot as a `data-card-gap` placeholder until the viewer's `correct` impact leaves `impacts` (keeping `ownLayoutCount` stable so center piles don't jump), then slides the hand closed; `useOwnGridHolds` / `useOpponentGridHolds` withhold appended penalty cards until their `newSlot` flight lands, targeting invisible landing-probe mirrors (`data-card-landing-index`). Reduced motion drops trails/wave/pulses for plain fades + labels.
- **Z-index stack:** `ToastStack` `z-[60]` > `CardFlightsLayer` `z-[55]` > focus stage `z-50` > elevated hand/timer `z-40` > scrim `z-30`.
- **CSS motion contract (`src/app/motion-contract.test.ts`):** custom non-Motion animations live only as `--animate-*` + `@keyframes` inside `@theme` in `src/app/globals.css`, consumed via utilities with per-element `motion-reduce:animate-none` / `motion-reduce:transition-none`. No standalone `@keyframes`, raw `animation:`/`transition:`, or inline style animations (Motion `transition={...}` props are permitted).

## UI/UX design system (Figma is the contract)
- **File:** `z6RIAsrYU0eNdaC62WaCa9` (`https://www.figma.com/design/z6RIAsrYU0eNdaC62WaCa9`). Pages: `Foundations & Components` (`0:1`), `Mobile · 390` (`1:4`), `Desktop · 1440` (`1:5`). If this file and Figma disagree, **Figma wins** — update this file in the same change.
- **Frames:** Mobile 390 — Home `3:79`, Lobby `3:125`, Board turn+drawn `4:61`, Match `4:187`, Results `3:187`. Desktop 1440 — Home `5:2`, Lobby `5:74`, Board turn `5:351`, Results `5:160`.
- **Approved divergences:** mobile results show all grids face-up (matching `5:160`); desktop own-grid shows 6 cards in one row (per `5:351`); `DrawnCardFocus` has no Figma frame.

| Colour token | Value | Use |
|---|---|---|
| `ink` | `#0E1B45` | table background |
| `raised` | `#182F78` | panels, seats |
| `delft` / `delft-light` | `#2349A8` / `#3F66C9` | card back, avatars / accent |
| `tile` / `tile-dim` | `#F5F7FD` / `#DCE3F5` | card face, text on dark / edge |
| `glaze` | `#A9BCEB` | secondary text, 1px strokes |
| `oranje` | `#FF7A1A` | active turn & primary action only |
| `suit-red` | `#D6303F` | hearts, diamonds, red King |
| `success` / `danger` | `#3FCF9B` / `#FF5C6C` | correct match / wrong match, penalty |

- **Type:** `Bricolage Grotesque` (`--font-ui`) for UI, `Fraunces` (`--font-display`) for card faces. Sizes: `display/xl` 64/68, `display/l` 40/44, `heading/h1` 28/34, `heading/h2` 20/26, `body` 16/24, `label` 14/20, `caption` 12/16, `code/room` 52/56.
- **Layout:** mobile `0–767`, desktop `768+` (max-width `1200`). Spacing `4/8/12/16/24/32/48`. Radius: card `10`, input `14`, panel `20`, pill `999`. Touch targets ≥ 48 px (chips ≥ 44 px); primary buttons 52 px, full-width on mobile.
- **Card sizes & grids:** S `44×62`, M `64×90`, L `92×130`. Max 4 rows × 5 cols; mobile ≤6 L (3 cols), 7–12 M (4 cols), 13+ S (5 cols); under 720 px tall step down (`compactMobileOwnGridSpec`). Cards wrap before shrinking.
- **Board layout:** one-screen mobile (`h-dvh`), table-centric desktop (no sidebar; menu holds room code/invite/settings/log/leave; `ActivityDrawer` at `≥1024`). `GameHeader` centers a seconds-only timer with step headline caption (flashes red under 5 s); How-to-Play is a matching `circle` button.
- **Copy:** concise, no apologies, never name a wrong-burned card.
- **Reading Figma (Composio CLI, `figma_briggs-gorse`):**
  ```bash
  composio execute FIGMA_GET_FILE_JSON -d '{"file_key":"z6RIAsrYU0eNdaC62WaCa9","ids":"4:61","depth":6}'
  ```
  Space calls (HTTP 429 rate limits; token lacks `file_variables:read` so read tokens from `Foundations` `2:83`). If Composio is unavailable or rate-limited, ask the user for exports instead of inventing layouts.

## Workflow
1. Read `docs/IMPLEMENTATION_PLAN.md` (and `docs/Dutch_Call_PRD.md` for rules, `docs/handover_task.md` for recent changes) before editing.
2. Make minimal, invariant-preserving changes; update `messages/{en,id,zh}.json` together for UI copy.
3. Verify with `npm run test`, `npx tsc --noEmit`, `npm run lint`, and `npm run build` (plus `npm run bench` / `npm run sim` when touching engine/server/protocol).
4. Append a dated entry to `docs/handover_task.md` (only edit `docs/IMPLEMENTATION_PLAN.md` for architecture, §4 contract, or §12 rule changes).

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
