# AGENTS.md

## Project
Web adaptation of the "Dutch Call" card game: real-time multiplayer (3-6 players), server-authoritative, no accounts.

## Status
- Scaffolded: Next.js 16 (App Router), React 19, TypeScript strict, Tailwind v4. `npm run dev / build / start / lint` exist.
- Phase 0 done: deps installed, `src/game/types.ts` contract (§4 of the plan) + `src/game/errors.ts`, `src/lib/env.ts`, `vitest.config.mts`, socket.io server bootstrap on :3001, placeholder Home. `npm run dev` starts Next on :3000 and the game server on :3001.
- **Phase 1 done (pure engine).** `src/game/**` implements: `rng.ts` (mulberry32), `deck.ts` (build/deal), `values.ts` (card values), `difficulty.ts` (5 presets + custom validation), `engine.ts` (the reducer: `applyAction` / `applyTimeout` / `createLobbyState`), `abilities.ts` (Jack/Queen), `scoring.ts` (standings), `view.ts` (`projectView`, the anti-cheat boundary), `testkit.ts` (fixtures + random-game harness). 127 vitest cases pass; `npm run bench` plays 1000 games with 0 invariant violations. The engine is pure — no `Date.now()`, no `Math.random()`, no I/O; ESLint enforces the import boundary.
- **Phase 2 done (authoritative game server).** `src/server/**` implements: `protocol.ts` (zod wire schemas, strict — a self-reported card value is rejected), `session.ts` (HMAC seat tokens + socket↔seat binding), `rooms.ts` (`RoomManager`: create/join/resume/settings/forfeit), `transport.ts` (Socket.io adapter; per-socket `game:view` projection), `timers.ts` (`DeadlineSweeper`: 30s decision windows, 8s reveals, 60s reconnect grace), `app.ts` (`createGameServer` factory), `index.ts` (bootstrap), `bots.ts` (headless bot client). `src/game/roster.ts` holds the pure roster helpers (seat removal only at a safe step boundary). Tests: `src/server/{protocol,rooms,integration}.test.ts` — 169 vitest cases pass in total. `npm run sim` plays headless games over real sockets and checks for leaks.
- Contract amendments made in Phase 2 (all recorded in `IMPLEMENTATION_PLAN.md`): the `burned` event's `rank` is `Rank | null` (a wrong burn discloses nothing); `GameView` gained `queenResolverId`; the protocol gained `room:settings` and `room:leave`.
- **Phase 3 done (Home + lobby):** `src/lib/client/**` (socket client with pending queue, seat-token storage, resume); `src/components/{home,lobby,ui,card}/**`; Home create/join (code + `?room=` prefill) and `/room/[code]` lobby with invite copy, seat list, host-only settings (presets + custom steppers, inline errors), start, leave and reconnect. The game board is still a Phase 4 placeholder (`GameInProgress`). Also landed: the provided logo/favicon (`public/logo.png`, `src/app/favicon.ico`, Home title lockup), a shared accessible How-to-Play dialog (`src/components/help/**`) reachable from Home, Lobby and the game header, an orange-outline `accent` Button variant used by `Leave room`, and the responsive Home layout rules (fan only below `md`; tablet/desktop 482 px centered form; desktop hero appears at `xl`, scaled to 0.92 until `1440`). Verified against the Figma Home/Lobby frames at 390 and 1440, with breakpoint/browser checks at 390/768/1024/1280/1439/1440. 175 vitest cases pass; lint, tsc and production build are clean.
- **Phase 4 done (game board + results):** `src/components/game/**` — `GameBoard` (orchestrator: subscriptions, toasts, feed, status, offset clock; the inner `GameSurface` is remounted on step change to reset selection/queen/peek/pending state), pure display helpers in `game-ui.ts` (clock formatting, grid specs, seat/headline/event copy, queen-target validation, `isRevealDisplayed` — a peeked face shows for ~3 s and never past the server's 8 s window), `use-now.ts` (shared ticker via `useSyncExternalStore`, running only while a countdown is live, plus `useIsDesktop`), `MatchBanner`, `DutchCallDialog`, `ConnectionBanner`, `ResultsScreen` (the original `TurnPanel`/`EventToast` were replaced by the Phase 7 table-centric surfaces — see the Phase 7 bullet). `/room/[code]` renders `<GameBoard>`; the `?local=1` dev flag selects `LocalGameClient` (`src/lib/client/local-client.ts`) which seats you with three simulated opponents acting from their own `projectView`. The three approved `GameView` additions (`discardPileCount`, `serverNow`, `players[].disconnectedAt`) landed in `src/game/view.ts` with leak tests. 209 vitest cases pass; lint, tsc, production build and `npm run sim` (5/5 games, 0 leaks) are clean.
- **Recorded design divergences (board/results):** mobile results show every grid face-up (matching desktop frame `5:160`, not the mobile mock); the desktop own-grid is 6 cards in one row per frame `5:351`, exceeding the "max 5 columns" token. (The "no Play again button" divergence was **resolved in Phase 5** — `room:rematch` landed, placement approved as Play again primary above Leave room secondary; details in `IMPLEMENTATION_PLAN.md` §9/§10.)
- **Phase 5 done (rematch + practice, 2026-11-14):** host-only `room:rematch` across `src/server/{protocol,rooms,transport}.ts` — an immediate fresh deal, same seats/settings, fresh seed, no lobby round-trip; refuses `NOT_ALLOWED` / `WRONG_PHASE` / `NOT_ENOUGH_PLAYERS` without touching the finished state, and clears `pendingForfeits` on every new deal. `GameClient.rematch()` implemented by `SocketGameClient` and `LocalGameClient`. `ResultsScreen` now shows the mock's actions: host **Play again** (primary) above secondary **Leave room**, non-hosts `Waiting for {host} to start the next game…`; host identity comes from the lobby (a forfeited host transfers there, not in the frozen results view); the toast stack renders over the results screen so refusals are visible. **Practice vs bots:** Home's ghost "Play with bots" → `/practice`, which reuses the lobby screen with you as host + three `LocalGameClient` bots (`autoStart: false`), a "Practice table" panel instead of the room-code panel, and a `Practice table · <difficulty>` board header; strictly in-process (plan §13 exception — bots never join a real room). The local bots now also Dutch Call when `canDutchCall`, decided only from their own `projectView`. 225 vitest cases pass; lint, tsc, production build and `npm run sim` (5/5 games, 0 leaks) are clean. The changelog and notes live in `handover_task.md`.
- **Phase 6 done (board polish, 2026-12-15; rules finalized in Phase 7):** one-screen mobile board (`h-dvh`, compact 48 px header, one-row opponent strip for 2–5, action bar above the hand, `useIsShortScreen` → `compactMobileOwnGridSpec` + S center piles below 720 px tall, `devIndicators: false`), L/M center piles matching the hand, a server-held selection that toggles via `clearSelection` (queen picks toggle too), the **20 s** match window with an irreversible **No match**, progress in the banner, system auto-resolve for disconnected/forfeited seats, a private wrong-match reveal that never publishes the rank, `activePeeks` slot metadata for other players (eye badge + slot glow, never a card value), and CSS keyframe motion disabled by `prefers-reduced-motion`. The Phase 6 rules terms `skipMatch`/`matchDecisions`/`seenCardCount` were superseded in Phase 7 (`finishMatching`/`matchDoneBy`/`gridVersion`) — see below and `IMPLEMENTATION_PLAN.md` §12.
- **Phase 7 follow-up (2026-12-15):** `PeekAnnouncement` generalized to `TableAnnouncement` (full-width `bg-black/60` band + `backdrop-blur-[2px]`) and now also announces the queen-swap phase via `tableAnnouncementFor`; `CardFlightLayer` moved out of the keyed `GameSurface` into `GameBoard` (flights now survive the event's step remount), `card-flights.ts` adds the two-way drawn-card swap flight (swapped-out card face-up to discard, drawn card face-down into the slot), all throw flights use the arc keyframe with distance-based lift + rotation, and `data-own-hand` supplies the viewer's seat fallback anchor. The opponent peek glow now uses Tailwind's built-in `animate-pulse` (custom `peek-pulse` removed). `card-flights.test.ts` added.
- **Phase 7 done (card-tap rules patch + table-centric board, 2026-12-15):** direct card taps replace the big action panel (`TurnPanel`/`EventToast` deleted); drawn-card `DrawnCardOverlay` (tap a hand card to select → "Swap with this card", or Discard; tapping the center drawn card reopens it), `StatusStrip` compact ≥44 px chips (Dutch Call, queen Swap cards/Skip, Show card), `MatchBanner` (rank, 20 s pill, `n/m done`, feedback, No match), `GameMenu` (native `<dialog>`: room code/invite copy, settings, How to play, activity log, Leave with inline confirm), `ToastStack` (non-blocking mobile toasts, max 2, 3.5 s, duplicate merge, persistent connection toast), `ActivityDrawer` (desktop `≥1024` collapsed larger-text log with unread count), non-modal `TableAnnouncement` ("Everyone can peek!" at setupPeek/awaitPeek with tokens, "Swap two cards!" at awaitQueenSwap, full-width translucent black band, 2.2 s auto/one-shot dismiss), and `CardFlightLayer`/`card-flights.ts` ghost flights driven by `client.onEvent` (skipped with reduced motion; mounted in `GameBoard` above the keyed `GameSurface` so step transitions do not cancel flights). **Rules:** `matchAttempts: MatchAttempt[]` + `matchDoneBy: PlayerId[]`; unlimited repeat correct/wrong burn attempts in one window (no cap/cooldown); wrong burn returns the card face down, gives the burner a private `wrongMatch` reveal and a penalty card while the center pile has one (`burned.penalty`; `false` on empty pile); `finishMatching` is irreversible; window closes early only when all players are in `matchDoneBy`, otherwise the 20 s timeout; disconnected/forfeited auto-done (`matchDone {reason:"system"}`); every `PlayerState.gridVersion` monotonic, bumped by burns/penalties/`swapDrawn`/both queen-swap sides; `burn`/`swapDrawn` carry `gridVersion` (`STALE_VIEW` on mismatch); protocol card indices bounded by `MAX_GRID_CARDS = 52*3`; transport settles deadlines before actions and applies each socket's actions in arrival order (burn atomic). Renamed/new events: `matchDone`, `matchWindowClosed`, `burned.penalty`, `cardDiscarded.cardIndex`, `peeked.kind`. 275 vitest cases pass (16 files); lint, tsc, `npm run bench` (1000 games, 0 violations), `npm run sim` (5/5 games, 0 leaks) and production build are clean. Details/deliberate choices: `IMPLEMENTATION_PLAN.md` §11a; v1 baseline entry in `handover_task.md`.
- Product spec lives in `Dutch_Call_PRD.md` — read it before implementing any game logic. It is the source of truth for rules, scoring, and screens. (Exception: A17 sets the match window to 20 s, amending the PRD's 30 s.)
- **The implementation plan is frozen at v1** (`IMPLEMENTATION_PLAN.md`). All changes after v1 are logged in `handover_task.md` — the running **Change Log & Notes** document: append a dated entry for every change (what changed, contracts/files touched, verified baseline) and keep its notes/open-decisions sections current. Only edit the v1 plan itself when architecture, a §4 contract or a §12 rule assumption changes.
- Build plan lives in `IMPLEMENTATION_PLAN.md` — read it before writing any code. It defines build order, module boundaries, the type contracts every layer codes against, and the PRD's unresolved rule questions (resolved, with defaults).

## Stack (decided — see IMPLEMENTATION_PLAN.md §1)
- Next.js (App Router), React, TypeScript, npm. Frontend → Vercel.
- Realtime: a dedicated authoritative game server process (Socket.io) holding room state and timers. Game server → Fly.io/Railway/Render via Docker. The engine in `src/game/**` is transport-agnostic.
- Card art: in-repo SVG components (no external assets, no licensing risk).
- Tests: vitest. Engine-only game simulation harness for rule validation.

## UI/UX design system — the Figma file is the contract
- **Design file:** "Dutch Call – UI/UX Design (Mobile + Desktop)" — https://www.figma.com/design/z6RIAsrYU0eNdaC62WaCa9 (file key `z6RIAsrYU0eNdaC62WaCa9`). Pages: `Foundations & Components` (`0:1`), `Mobile · 390` (`1:4`), `Desktop · 1440` (`1:5`).
- **The rule:** any screen you build or touch must match that design. Never invent a colour, font, radius, spacing step, breakpoint or layout. The tokens mirrored below are a copy of the design's `Foundations` frame (`2:83`) — **if this file and Figma disagree, Figma wins and you fix this file in the same change.**
- Read the design before writing UI code, and keep the two in sync: PRD/plan own the *rules*, Figma owns the *look*.

### Design tokens (mirror of the Figma `Foundations` frame)
Colours — one orange action colour on a Delft-tile blue table:

| token | value | used for |
|---|---|---|
| `table/ink` | `#0E1B45` | table background |
| `table/raised` | `#182F78` | panels, seats |
| `delft` | `#2349A8` | card back, avatars |
| `delft-light` | `#3F66C9` | card-back accent |
| `tile` | `#F5F7FD` | card face, text on dark |
| `tile-dim` | `#DCE3F5` | card edge |
| `glaze` | `#A9BCEB` | secondary text, 1px strokes |
| `oranje` | `#FF7A1A` | primary action, active turn — **never decorative** |
| `suit-red` | `#D6303F` | hearts, diamonds, red King |
| `success` | `#3FCF9B` | correct match |
| `danger` | `#FF5C6C` | wrong match, penalty |

Type — **Bricolage Grotesque** for UI, **Fraunces** for card faces:

| token | size / line-height | weight |
|---|---|---|
| `display/xl` | 64 / 68 (tracking −2) | ExtraBold |
| `display/l` | 40 / 44 | ExtraBold |
| `heading/h1` | 28 / 34 | Bold |
| `heading/h2` | 20 / 26 | SemiBold |
| `body/default` | 16 / 24 | Regular |
| `label/default` | 14 / 20 | Medium |
| `caption` | 12 / 16 | Medium |
| `code/room` | 52 / 56 (tracking +4) | ExtraBold |

Layout & behaviour (design's own rules):
- Breakpoints: mobile `0–767` (design at 390), desktop `768+` (design at 1440, content max-width **1200**).
- Spacing scale **4 / 8 / 12 / 16 / 24 / 32 / 48**. Radius: **card 10, input 14, panel 20, pill 999**. Touch targets ≥ 48 px; primary buttons 52 px tall and full-width on mobile.
- Card grid: max **4 rows × 5 columns**; `columns = ceil(cards / rows)`; your grid uses L/M cards, opponents use S. Mobile: ≤ 6 cards use L (3 columns), 7–12 use M (4 columns), 13+ use S (5 columns); under 720 px tall the board steps one size smaller (`compactMobileOwnGridSpec`) so 360×640 stays one screen. Desktop: your row L, opponents S in 3 columns. **Cards wrap before they shrink.**
- Orange marks the active turn and the one action that advances it: primary button, active seat ring, timer pill. Nothing else.
- Server timers are always visible as a countdown pill: 30 s for the decision/ability windows and **20 s** for the match window (plan A17); reconnect grace is 1 min. Hidden cards always show the tile back.
- Motion is CSS-only (Tailwind `@theme` keyframes in `globals.css` plus Tailwind built-in animations such as `animate-pulse` for the opponent peek glow and `animate-card-enter`/transition utilities elsewhere) plus the fixed ghost-card `CardFlightLayer`, and limited to state changes the server already announced: draw/discard entrance, drawn-card zoom, pile pop, card reveal, the opponent peek glow, a penalty drop-in, and wrong-match shake; card flights last 320 ms (380 ms arcing throws) with a 40 ms arc stagger, distance-based lift and rotation. `prefers-reduced-motion` makes every state instant and skips flights entirely. Sound is still out of scope. (The design's "peek re-hides after ~3 s" is client-side only; the server reveal window stays 8 s per plan §12 A5, and a client must never keep a value past it.)

### Components (Figma `Component bench` frame `2:172`)
- **Card** — `Type` Back/Black/Red × `Size` S/M/L. Sizes: S 44×62, M 64×90, L 92×130. Rank/suit art in the mock is a placeholder: render the real deck from the server-provided card id, keep the tile card back.
- **Button** — Primary / Secondary / Ghost / Accent, 52 px tall. Accent is the orange-outline variant (`Leave room`) and is not a second primary action.
- **Seat** — Idle / Active / Offline: 36 px avatar, name, status (`6 cards`, `Their turn · 0:24`, `Reconnecting 0:42`).
- **How to play** — shared native `<dialog>` + trigger (`src/components/help/**`), used on Home and Lobby; the board reaches it through `GameMenu`. Native focus trap/Escape, X/backdrop close, focus returns to the trigger/menu button.
- **Table surfaces (Phase 7)** — `ChipButton` (≥44 px pill: primary/secondary/accent, for No match, Swap/Discard, Dutch Call, Swap cards/Skip, Show card), `ToastStack` (toasts), `ActivityDrawer` (desktop ≥1024 larger-text log), `TableAnnouncement` (non-modal full-table text overlay with a full-width translucent black band; peek and queen-swap phases), `CardFlightLayer` (decorative ghost cards, persistent across step transitions).

### Screens (frame ids to implement against)
- Mobile 390: Home `3:79` · Lobby (host) `3:125` · Board, your turn + drawn card `4:61` · Board, match window `4:187` · Results `3:187`.
- Desktop 1440: Home `5:2` · Lobby (host) `5:74` · Board, your turn `5:351` · Results `5:160`.
- Home responsive rules: fan only below `md`; `md–1279` is the 482 px centered form with no hero; `xl` (1280) shows the desktop hero scaled to `0.92`; `≥1440` is full scale on the 1200 px content rail. The hero may run past the rail but must never clip or create horizontal overflow.
- Mobile board: one screen, no page scroll — compact 48 px header (menu · headline · timer), opponents in a single row that fits 2–5 seats, center piles, compact status/match strip (or drawn-card overlay) directly above your hand, then your cards. Cards step down under 720 px tall; the surface scrolls rather than clips rare overflow (queen-swap picking / >20-card grids).
- Desktop/tablet board (`≥768`): table-centric — **no sidebar**; same header/rail/center/status/hand order on the 1200 px rail. Opponent grids show compact overlapping S-card fans; the arc widens at `≥1024`. Room code/invite, settings, How to play, activity log and Leave live in `GameMenu`; desktop `≥1024` also has the collapsed `ActivityDrawer`. Guide: UNO Online-style table-centric essentials only.
- Turn states to cover: waiting for others → your turn: tap the draw pile → drawn-card overlay: tap a hand card to select then swap/discard (30 s) → match window for everyone: tap matching cards to burn (repeatable; wrong = private peek + penalty) or **No match** (20 s) → Jack peek ("Everyone can peek!" overlay) → Queen swap (pick any two cards, Swap cards / Skip) → Dutch Call (only with exactly 1 card) → disconnected seat (1 min grace).
- Copy: say what happened and what to do, no apologies (`Wrong guess — penalty card added.` when a penalty was drawn, `Wrong guess — tap another card to try again, or choose No match.`, `Waiting for a player…`, `Priya lost connection`, `Reconnecting 0:42`). A wrong burn must never name the burned card.
- Not drawn yet, but same tokens: Jack/Queen ability prompts, Dutch Call confirm, custom-difficulty stepper, join-by-link error (room full / not found), reconnect screen.

### Reading the design with Composio (Figma toolkit)
The Composio CLI is a Linux/macOS binary — on a Windows box run it inside WSL (`wsl -d Ubuntu -- bash -lc '...'`, binary at `~/.local/bin/composio`). On Linux run it directly. The CLI is logged in with an **active Figma connection** (`figma_briggs-gorse`), so no re-auth is needed **where it is installed**; it is not installed on every machine, and a missing binary or a Figma HTTP 429 is a hard blocker on that machine. If you cannot read the frames, ask the user for PNG/SVG exports of the screen — do not substitute your own layout.

```bash
composio tools list figma                                    # 52 Figma tools
composio execute FIGMA_GET_FILE_METADATA -d '{"file_key":"z6RIAsrYU0eNdaC62WaCa9"}'
composio execute FIGMA_GET_FILE_JSON -d '{"file_key":"z6RIAsrYU0eNdaC62WaCa9","depth":2}'          # page + frame tree
composio execute FIGMA_GET_FILE_JSON -d '{"file_key":"z6RIAsrYU0eNdaC62WaCa9","ids":"4:61","depth":6}'  # one screen
composio execute FIGMA_DOWNLOAD_FIGMA_IMAGES -d '{"file_key":"...","images":[{"node_id":"2:92","file_name":"swatch.png","format":"svg"}]}'
```
Caveats: Figma rate-limits the file endpoint (HTTP 429) — space calls out, one screen per minute is safe; and the connected token lacks `file_variables:read`, so `FIGMA_EXTRACT_DESIGN_TOKENS` / `FIGMA_GET_LOCAL_VARIABLES` return empty/403 — read the tokens from the `Foundations` frame instead. Large responses are written to a file (`storedInFile: true`) rather than stdout.

### Implementing the tokens
- Tailwind v4 is CSS-first: put the tokens in the `@theme` block of `src/app/globals.css` (`--color-ink: #0e1b45;` …, `--radius-card: 10px;` …) and consume them as utilities (`bg-ink`, `rounded-card`). The default `md` breakpoint is 768 px, which already matches the design.
- Load the fonts with `next/font/google` (`Bricolage_Grotesque`, `Fraunces`) and expose them as `--font-ui` / `--font-display` in `@theme`.
- Reuse the plan's `src/components/card/` (plan §9) for `CardFace` / `CardBack`; the design's tile-back replaces the plan's "one uniform SVG back" only in styling — keep it an in-repo SVG (no external assets).

## Rules agents will likely get wrong (from PRD)
- Server-authoritative state: the server holds true hand/deck state; clients must never self-report card values (anti-cheat). "Peeked" cards are the only ones a client may know.
- A reveal binds to the **card**, not to the grid slot. If the slot's card is replaced (queen swap, swap-draw) the reveal dies — otherwise a player sees a card they never peeked.
- A **wrong burn discloses nothing publicly**: the card returns to its slot face down and the `burned` event carries `rank: null`; only the burner gets a private `wrongMatch` reveal in their own `myGrid`, plus one penalty card drawn from the center pile while it is non-empty (`burned.penalty`). Do not "helpfully" send the rank.
- Match attempts are **unlimited**: correct and wrong burns both keep the player eligible (no cap, no cooldown). A wrong guess never resolves the player; only **No match** (`finishMatching`, irreversible) or a `system` auto-done records `matchDoneBy`. The window closes early only once every player is in `matchDoneBy`, otherwise on the 20 s timeout; clearing a grid still wins instantly. If the center pile is empty a wrong guess has `penalty: false`.
- A queen swap may pick **any** two cards: the holder's own grid and another player's, two other players', or two cards of one grid. A card cannot be swapped with itself.
- scoring: red King = 13, black King = 0, Jack/Queen = 10, number = face value; lowest total wins.
- Difficulty presets change cards/player and deck count (Easy 4/1 to Memorizer 12/3), plus Custom.
- Cards: standard 52-card deck, no jokers.
- Joining is name-only (host creates room; players join by code or shareable link).
- A client may act on a view that has gone stale; the server must **refuse** that action rather than apply it. A refusal is correct behaviour. `burn` and `swapDrawn` carry `gridVersion` (`myGridVersion`, monotonic per player, bumped on every grid change including penalties and both sides of a queen swap); a mismatch is refused with `STALE_VIEW` — do not drop the guard, because a correct burn shifts every later index. Protocol grid indices are bounded by `MAX_GRID_CARDS = 156` (0–155) because penalties can grow a grid past 20.
- The match window closes when `matchDoneBy` covers every player (`finishMatching` or `reason: "system"` auto-done for disconnected/forfeited seats) or on the 20 s timeout; `matchAttempts`/`matchDoneBy` are cleared on close, turn advance, game end and rematch. The transport settles expired deadlines before applying an action (`settleRoomState`), so a late action is refused after the timeout broadcast; same-socket actions apply in arrival order; burn application is atomic. `skipMatch`/`matchSkipped`/`seenCardCount`/`matchDecisions`/`burnableBy` are retired — frontend + server deploy together.
- Peek visibility to other players is **slot metadata only** (`activePeeks`: who, which slot, until, kind). Never serialise the peeker's card id, rank, suit or value into `GameView`.

## Before writing any code
- Read `IMPLEMENTATION_PLAN.md` in full. It carries the type contracts (§4), the phase exit criteria, and the resolved rule ambiguities (§12).
- `IMPLEMENTATION_PLAN.md` §14 lists the gotchas that break this game most often — engine purity, per-player view projection, rank-based matching, match-window scope.
- For anything that renders, also read the "UI/UX design system" section above and the Figma frames it points at. Figma is the look, the PRD/plan are the rules — never trade one for the other.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
