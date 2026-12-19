# Change Log & Notes

Running document for every change after the v1 baseline. The architecture contract and build plan are frozen in `IMPLEMENTATION_PLAN.md` **(v1)**; this file records what changed, how it was verified, what is still open, and what the next agent needs to know.

**How to update this file (every change):**
1. Add a new dated entry at the top of **Change log** (newest first) — what changed, files/contracts touched, tests added/updated, deliberate choices.
2. Refresh **Verified baseline** with the current test count and the command results you actually ran.
3. Move any resolved items out of **Open decisions**; add any new ones with the question and the implemented default.
4. Keep **Notes for the next agent** current with non-obvious invariants/gotchas.
5. If the change alters architecture, a §4 contract or a §12 rule assumption, update the matching section of `IMPLEMENTATION_PLAN.md` and bump its version line too.

---

## Verified baseline

- **Stage:** v1.2 shipped (Phases 0–7 complete) + board overlay/card-flight follow-up + practice upgrade/table copy (2026-12-16) + bot pace/announcement/timer follow-up (2026-12-17) + Tailwind-authored motion ruleset (2026-12-17) + **Phase 8 Step 1 (Motion card animation, 2026-12-19, branch `dev`)**.
- **Tests:** 307 vitest cases pass across 20 files.
- **Checks:** `npm run lint` clean · `npx tsc --noEmit` clean · `npm run build` clean (`/dev/cards` emitted as a static route) · `npm run bench` (1000 games, 0 violations) clean · `npm run sim` (5/5, 0 leaks) clean · motion-contract tests updated for Motion.
- **Uncommitted state:** working tree sits on `dev` (branched from `main` after `2dc82eb phase 5 complete`) and carries the Phase 6 polish + Phase 7 patch + the 2026-12-16 practice/copy changes + the 2026-12-17 motion ruleset change + the 2026-12-19 Phase 8 Step 1 work (including `package.json`/lock with `motion` 15.0.3); preserve all of it when committing.

---

## Change log

### 2026-12-19 — Phase 8 Step 1: shared `<Card>`, Motion draw→focus stage, `/dev/cards`

**Dependency:** `motion` 15.0.3 added (`import { motion, MotionConfig, useReducedMotion, useSpring } from "motion/react"` — boards wrap in `<MotionConfig reducedMotion="user">`).

**Opaque card identity (contract change, `IMPLEMENTATION_PLAN.md` v1.3):**
- `Card.publicId` minted by `assignPublicIds(cards, rngState)` **after** the deal shuffle (two RNG draws per card; independent of rank/suit/deck; carried with the card across every move). `buildDeck` leaves `publicId: ""`; `startGame` deals the tagged cards and stores the advanced RNG state. Engine stays pure (no `Math.random()`/`Date.now()`).
- `GameView` gained `cardId` on `myGrid[]`, own `drawnCard`, `discardTop`, plus `Standing.grid[]` (identity only; opponents' grids count-only; draw pile never projected). `view.test.ts` leak tests assert the opaque `^k[0-9a-z]+$` shape and that hidden cards' ids never leak; `local-client.test.ts` updated; `scoring.ts`/`scoring.test.ts` updated; `testkit.card` and the `integration.test.ts` card helper stamp synthetic ids.

**Shared card + focus UI:**
- New `src/components/card/Card.tsx` — one shared card at any width: outer Motion wrapper owns `layout`/`layoutId`, selection lift (`y`), DOM anchor `data-card-id`, stable overlay `<button>` for taps; inner element owns the 3D `rotateY` flip. `face: null` renders the back only (hidden face art never mounts). `flipOnMount` plays back→face on entrance. `src/components/card/card-motion.ts` holds the shared transitions (flip, lift, focus spring, tilt, fallback entrance timers). `CardFace`/`CardBack` gained `fluid`.
- Migrated `CardSlot`/`PlayerGrid`, `CenterPiles` (synthetic `pile:draw` back; draw pile no longer shows "You drew"), `OpponentRail` (synthetic `opp:${playerId}:${index}` backs), `ResultsScreen` to `<Card>`; grid keys/layoutIds use `card.cardId` (never the array index).
- New `DrawnCardFocus` (mounted in `GameBoard` outside the keyed `GameSurface`, keyed by `drawn.cardId`) replaces `DrawnCardOverlay` (deleted) and the center "You drew" slot/`drawnOpen` state/"Show card" chip. On tap Draw: card flies from `[data-pile="draw"]` (~400 ms spring), flips face up, grows to min(60vw, 320px) clamped to the band between the header and hand (`card-focus-geometry.ts`, pure + tested), caption `"4 of hearts, 4 points"` (`drawnCardSummary` updated), **Swap** (enabled once `selectedIndex !== null`) + **Discard** below it. Fixed `z-30` scrim dims/blurs the table; hand section (`data-own-hand-section`) and turn timer (`data-turn-timer` via `GameHeader` `focusMode`) stay bright at `z-40`; `ToastStack` raised to `z-[60]`. Desktop fine-pointer cursor tilt via `useSpring` + rAF, off for touch/coarse/reduced motion. Reduced motion: opacity fade only.
- Input lock: `pendingView` lifted to `GameBoard`; `onDrawSent` records the draw request so the focus stage animates only after the viewer's own draw (reconnect mid-`awaitChoice` mounts settled); hand taps and Swap/Discard lock until `onEnterSettled` (or 650 ms fail-safe / 160 ms reduced), refusal, or unmount (turn timeout mid-animation). Turn timeout unmounts the stage cleanly. Discard/Swap send the usual server actions; the focus closes when the next view arrives (flights are Step 2 — no ghost flights mounted in Step 1; `CardFlightLayer` files retained but unmounted).
- `src/app/motion-contract.test.ts` updated: still forbids `@keyframes` outside `@theme`, raw CSS animation/transition declarations, global reduced-motion media queries, inline `style={{ animation/transition }}` (now scoped to `style={{…}}` so Motion `transition={…}` props are allowed), and still enforces `motion-reduce:animate-none` / `transition-none` pairing on Tailwind utilities.
- `/dev/cards` (`src/app/dev/cards/page.tsx` + `src/components/dev/CardPlayground.tsx`): mock table using the real `<Card>`, `CenterPiles`, `PlayerGrid`, `DrawnCardFocus`; buttons **Draw & focus**, **Reset table**, a live 30 s timer and mock server timeout (auto-discards the focused card even mid-animation). Deliberately available in production/preview builds (no `notFound()` gate, `metadata.robots` noindex) so it can be tested on devices without a room. It holds no game state and is not linked from the app.

**Docs:** `AGENTS.md` status/motion/components/rules updated; `IMPLEMENTATION_PLAN.md` bumped to v1.3 (§4.1/§4.4 opaque IDs, §11/§11a motion notes); this file.

**Verified:** 307 vitest cases (20 files, including new `card-focus-geometry.test.ts`); `npm run lint`, `npx tsc --noEmit`, `npm run build` clean; `npm run bench` (1000 games, 0 violations) and `npm run sim` (5/5, 0 leaks) clean. Manual mobile/desktop testing of Step 1 via `/dev/cards` and `/practice` is the next hand-off.

**Deliberate choices / open confirmations:**
- No Figma frame exists for the focus mode; approved divergence: scrim + elevated hand/timer, focus card size min(60vw, 320px) clamped on short phones, caption/button column, desktop cursor tilt.
- `/dev/cards` ships in production (explicit user override of dev-only) — no game data, noindex.
- Step 2 (discard/swap/opponent flights) and Step 3 (hand gap close with ~450 ms hold + ~250 ms slide) are **not** implemented yet.

### 2026-12-17 — Tailwind-authored motion ruleset, per-element `motion-reduce:`

- **Rule (now in `AGENTS.md` + `IMPLEMENTATION_PLAN.md` v1.2):** custom animations exist only as `--animate-*` tokens with their `@keyframes` inside the `@theme` block of `globals.css`, consumed as `animate-*` / `transition-*` / `duration-*` / `ease-*` / `motion-reduce:` utilities. No standalone `@keyframes`, no raw `animation:` / `transition:` declaration, no inline style animation, no separate motion stylesheet, no global reduced-motion media query. Visual style is unchanged: all 11 keyframes (`card-enter`, `card-zoom`, `card-land`, `pile-pop`, `card-reveal`, `penalty-in`, `wrong-shake`, `card-flight`, `card-flight-arc`, `pop-in`, `timer-danger`) keep their timings and curves, and the `--animate-*` shorthands now reference `var(--ease-out-snap)` instead of repeating the cubic-bezier literal.
- **Reduced motion:** the raw `@media (prefers-reduced-motion: reduce)` block at the end of `globals.css` was deleted. Every animated site now carries `motion-reduce:animate-none` (CardSlot, PlayerGrid, CenterPiles, GameHeader, OpponentRail, CardFlightLayer, DrawnCardOverlay, TableAnnouncement) and every transition site carries `motion-reduce:transition-none` (Button, TextField, ChipButton, CardSlot, CenterPiles, OpponentRail, ToastStack, ActivityDrawer, GameMenu, DrawnCardOverlay, SettingsPanel, PracticePanel, HowToPlayButton, HowToPlayDialog). `CardFlightLayer`'s JS `matchMedia` gate is unchanged. CardFlightLayer keeps its inline `animationDelay` + `--flight-*` custom properties (per-card stagger and runtime geometry, not an animation definition).
- **Enforcement:** `src/app/motion-contract.test.ts` (new, 6 cases) asserts: `@keyframes` only inside `globals.css` `@theme`; no raw `animation:` / `transition:` declarations in any CSS; no `@media (prefers-reduced-motion …)`; no inline style `animation*` / `transition*` (except `animationDelay` / geometry); every `.tsx` using `animate-*` also carries `motion-reduce:animate-none`, and every `.tsx` using `transition-*` also carries `motion-reduce:transition-none` (per-file heuristic).
- **Docs:** `AGENTS.md` motion bullet rewritten; `IMPLEMENTATION_PLAN.md` §11/§11a motion notes amended and version bumped to v1.2.
- **Verified:** 301 vitest cases (19 files); `npm run lint`, `npx tsc --noEmit`, `npm run build` (confirmed the emitted CSS keeps `--ease-out-snap` and that `motion-reduce:animate-none` / `transition-none` sort after the base utilities), `npm run bench`, `npm run sim` all clean.

### 2026-12-17 — bots act via the sweeper, game-start/turn-start overlays, centered seconds timer

- **Bots think promptly in practice/local mode:** `LocalGameClient.sweep()` now calls `runBots()` on every tick (and broadcasts only when a timeout, reveal expiry or bot action changed state), so a held bot decision lands on its own instead of waiting for a human action or the full step deadline (previously the 20 s match window could sit untouched). `BotPolicyOptions` gained `humanIds`; bots that matched nothing hold "No match" until every listed human seat is in `matchWindow.done`, capped at `BOT_MATCH_DECISION_MS = 9_000` (was 2.5 s and unticketed). `LocalGameClient` passes `humanIds: ["you"]`. `bot-policy.test.ts` updated; `local-client.test.ts` gained a test that a plain `sweep()` after the hold marks all bots done in an open match window.
- **Table announcement overrides + pop-in:** `tableAnnouncementFor` now shows `"Game on!"` + the peek instruction at `setupPeek` and announces `turnStart` for all players as `"<player_name>'s turn"` (detail: `Tap the draw pile — or call Dutch.` when `canDutchCall`, else `Tap the draw pile to draw.` for your own turn; `Wait for <name> to draw.` for others); peek and queen-swap copy unchanged. `globals.css` adds `--animate-pop-in` (`pop-in` 320 ms, 0.86 → 1.04 → 1) and `TableAnnouncement` uses it on the band (replacing the card-enter/card-zoom pair). `game-ui.test.ts` updated.
- **Header timer:** `GameHeader` now takes `now` instead of the formatted `clock`; it centers a larger seconds-only countdown (`secondsLeft`, `text-h2` mobile / `text-h1` desktop in an orange border pill) with the step headline as a small caption underneath (`text-caption` / `text-label`), and switches to `animate-timer-danger` (color/border flash between red and tile) when ≤ 5 s remain. With no live deadline the headline is centered alone as before. `GameBoard` no longer computes the old `m:ss` header clock; result: no more "Match window" dominating the top bar. Header height is `h-14 md:h-16`.
- **In-game How to play trigger moved:** `GameMenu` no longer holds a How to play button/dialog state. `HowToPlayButton` gained a `circle` appearance (48 px, raised fill + glaze border, matches the menu circle); `GameHeader` renders `<HowToPlayButton appearance="circle" iconOnly />` — on mobile it sits at the right edge of the top bar, on `md+` it sits immediately right of the menu circle (balanced by a 104 px right spacer so the centered timer stays centered). Same shared `HowToPlayDialog`; focus returns to the header trigger.
- **Verified:** 295 vitest cases (18 files); `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm run bench` (1000 games, 0 violations), `npm run sim` (5/5, 0 leaks) clean. Practice flow backfilled in `AGENTS.md` and this baseline.

### 2026-12-16 — Home "Play with bots" button styled like the other actions

- `src/components/home/HomeScreen.tsx`: the Home practice entry switched from the text-only `ghost` variant to the `secondary` outlined pill (same 52 px/full-width button chrome as Join game), keeping it distinct from the orange Create game primary and keeping the "Practice a full game against 2–5 bots." caption.

### 2026-12-16 — practice bot count + memory, table announcements, penalty cap, results header

**Practice bot mode**
- `src/lib/client/bot-policy.ts` (new) owns the bots' decision policy: peeks unremembered slots first, draws/discards, Dutch Calls, burns from `known` (a `Map<slot, Rank>` filled from setup peeks, Jack peeks and private wrong-match reveals), presses "No match" **immediately** once it has burned a match in the window (a bot that matched nothing still holds 2.5 s so the window never closes before the human looks), declines queen swaps. Memory is reconciled against `myGridVersion` (cleared when the grid changed in a way the bot cannot model, e.g. someone else's queen swap), shifted after a correct burn and slot-deleted after `swapDrawn`. Bots still act only on `projectView(state, bot.id, now)`.
- `LocalGameClient`: `bots` is now mutable; new `botCount` option (default 3), exported `MIN_BOTS = 2` / `MAX_BOTS = 5` / `maxBotsForSettings(settings)`, and a practice-only `setBotCount(count)` that rebuilds the lobby roster and refuses counts the current cards/decks cannot seat (routes through `onSettingsError`, no silent settings change). `GameClient` gained the optional `setBotCount?()` method (network client does not implement it).
- UI: `PracticePanel` gained a −/+ bot stepper wired from `RoomView`; `PlayerList` takes `practice` and stops rendering empty waiting seats; Home's ghost caption now says 2–5 bots.

**Table announcements**
- `TableAnnouncement` moved from the keyed `GameSurface` into `GameBoard` so event-driven announcements survive the step transition. New event-driven **"Dutch Call!"** overlay on the `dutchCalled` event ("You called Dutch — one card left." / "<name> called Dutch — one card left."), auto-cleared after 2.2 s.
- `game-ui.ts` `tableAnnouncementFor`: peek copy now always states the count (`Peek at 1 card — tap one of yours.` / `Peek at N cards — tap each one.`) because Jack tokens stack; queen-swap copy names the resolver (`You call swap!` / `<name> calls swap!`). A `queenSwapped` nonce re-keys the step announcement so the same holder swapping twice in one turn re-shows it.

**Rules**
- Engine: `MAX_PENALTIES_PER_WINDOW = 6` — a wrong burn draws a penalty card only while the actor has fewer than 6 `penalty: true` entries in `state.matchAttempts`. Further wrong burns still record and reveal privately with `burned.penalty: false`. Deliberately secret (not in `GameView`, not in copy); no new persistent state. `IMPLEMENTATION_PLAN.md` §12 A3/A24 amended (version bumped to v1.1).

**Results**
- `ResultsScreen`: `Final standings` heading + `Points · lowest wins` caption above the standing rows.

**Copy**
- Wrong-burn toast with no penalty: `… burned the wrong card — no penalty card` (covers both the empty pile and the new cap).

**Tests**
- `bot-policy.test.ts` (new): burns after the reveal window closes, presses No match immediately after a successful burn (and still holds 2.5 s when it matched nothing), forgets on an unexpected grid version, shifts slots after a correct burn, resets per deal.
- `practice-client.test.ts`: add/remove bots within 3–6 seats and refusal outside it; settings-constrained cap refusal. `engine.test.ts`: the 6-penalty cap leaves the pile untouched and reports `penalty: false`. `game-ui.test.ts`: named swap copy and the peek-count copy.

**How to test personally:** `/practice` → use the bot stepper (−/+ between 2 and 5) → Start game; peek as usual and watch bots burn cards they peeked earlier; trigger a Jack to see "Everyone can peek!" with the count; discard a Queen to see "<name> calls swap!"; call Dutch to see the "Dutch Call!" band; end a round to check the `Final standings` header.

### 2026-12-15 — board announcements + card-throw follow-up

**UI**
- `PeekAnnouncement` generalized to `TableAnnouncement` (`src/components/game/TableAnnouncement.tsx`): full-width translucent black band (`bg-black/60` + subtle `backdrop-blur-[2px]`) behind the copy so it stays readable over cards; still non-modal, 2.2 s auto-dismiss, one-shot tap/key dismiss.
- `game-ui.ts` `peekAnnouncementFor` → `tableAnnouncementFor`: keeps the peek announcement at `setupPeek`/`awaitPeek` with tokens and adds the queen-swap announcement (`"Swap two cards!"`) at `awaitQueenSwap` for both the resolver (`"Pick any two cards on the table."`) and onlookers (`"<name> can swap any two cards."`). `game-ui.test.ts` updated.
- `CardFlightLayer` moved out of the keyed `GameSurface` into `GameBoard` — previously the event fired, the view updated, and the step-keyed `GameSurface` remounted and destroyed the flights before they painted. It now persists across step transitions (and over the results screen).
- `CardFlightLayer` resolves anchors at event time and retries missing endpoints next animation frame; added `data-own-hand` on the viewer's grid wrapper so viewer-seat fallbacks resolve. `card-flights.ts`: `cardDiscarded` with a `cardIndex` (drawn-card swap) now produces two flights — swapped-out card face-up to discard + drawn card face-down into the vacated slot; discard/burn/penalty flights use arcs. Arc lift scales with throw distance, ghost cards rotate mid-flight and carry a drop shadow; `globals.css` flight keyframes extended (320 ms straight / 380 ms arc, 40 ms stagger).
- Opponent peek glow switched from the custom `peek-pulse` keyframe to Tailwind's built-in `animate-pulse`; removed `--animate-peek-pulse` from `@theme`. Announcement uses existing `@theme` animations (`animate-card-enter` / `animate-card-zoom`) and Tailwind utilities throughout.
- Added `src/components/game/card-flights.test.ts` mapping tests.

**Docs**
- Updated `AGENTS.md` component/motion notes and this changelog.

### 2026-12-15 — v1 baseline (Phase 7: card-tap rules patch + table-centric board)

Direct card-tap play, unlimited repeat match attempts, No match progress, toasts/activity drawer/menu, peek announcement, CSS + ghost-card motion, and the table-centric layout landed on top of the Phase 6 polish (same working tree). Nothing from Phase 6 was reverted except the old `TurnPanel`/`EventToast` surfaces it superseded.

**Engine / view / server**
- `GameState` uses `matchDoneBy: PlayerId[]` + `matchAttempts: MatchAttempt[]`; `burnableBy` and `matchDecisions` retired.
- `skipMatch` → `finishMatching` (irreversible); `matchSkipped` → `matchDone {reason:"player"|"system"}`; added `matchWindowClosed {reason:"allDone"|"timeout"}`.
- Unlimited correct/wrong burn attempts per 20 s window (no cap/cooldown). Wrong burn returns the card face down, gives only the burner a private 8 s `wrongMatch` reveal (~3 s displayed) and draws a penalty card from the center pile while one exists (`burned.penalty`; `false` on empty pile). Wrong guess never resolves the player; window closes early only when every player is in `matchDoneBy`, otherwise on the 20 s timeout; disconnected/forfeited seats auto-done (`reason:"system"`). Clearing a grid still wins instantly.
- Per-player monotonic `gridVersion` replaces `seenCardCount`; bumped by burns/penalties/`swapDrawn`/both queen-swap sides, carried on `burn`/`swapDrawn`, exposed as `myGridVersion`; mismatch refused with `STALE_VIEW`. Protocol grid indices bounded by `MAX_GRID_CARDS = 52 * 3` (0–155).
- Added `clearSelection`, `burned.cardIndex`, `cardDiscarded.cardIndex`, `peeked.kind`, `Reveal.kind` (`setup`/`jack`/`wrongMatch`). View gained `matchWindow.done/pending/total`, `canFinishMatching`, private `myMatch` counters, `selectedIndex`, `activePeeks` (slot metadata only).
- Transport settles expired deadlines before applying actions (`settleRoomState`), applies per-socket actions in arrival order, burn application atomic; rapid second burns get `STALE_VIEW` without double penalty. `matchAttempts`/`matchDoneBy` cleared on window close, turn advance, game end and rematch.

**UI**
- Deleted `TurnPanel`/`EventToast`; direct card taps drive peek / swap-select / burn / queen-pick, draw pile draws.
- New: `DrawnCardOverlay` (name + points, tap hand card → "Swap with this card", Discard, reopen via "Show card" chip), `StatusStrip` (compact ≥44 px chips for Dutch Call, queen Swap cards/Skip, Show card), `MatchBanner` (rank, 20 s pill, `n/m done`, private feedback, No match), `GameMenu` (native `<dialog>`: room code/invite copy, settings, How to play, activity log, Leave with inline confirm; Help returns focus to the menu trigger), `ToastStack` (non-blocking, max 2, 3.5 s auto-dismiss, tap dismiss, duplicate merge, persistent connection toast), `ActivityDrawer` (desktop `≥1024` collapsed larger-text log with unread count), `PeekAnnouncement` (non-modal "Everyone can peek!" at `setupPeek`/`awaitPeek` with tokens, 2.2 s auto / one-shot dismiss without swallowing the tap), `CardFlightLayer` + `card-flights.ts` (ghost flights from `client.onEvent`, ~260 ms, 40 ms arc stagger, skipped for reduced motion).
- Table-centric layout: no sidebar; mobile one-screen `h-dvh` with scroll fallback for rare overflow (>20-card grids, queen picking); desktop/tablet `≥768` uses the same header/rail/center/status/hand order on the 1200 px rail with overlapping opponent fans; arc widens at `≥1024`. `useIsShortScreen` steps mobile cards down below 720 px tall.
- Motion via CSS `@theme` keyframes (enter/zoom/land, pile pop, reveal flip, peek pulse, penalty drop-in, wrong-match shake) + ghost flights; `prefers-reduced-motion` makes all state instant and skips flights.
- Copy: `matchBannerBody`/`wrongBurnCopy` no longer claim "penalty card added" when only `myMatch.last === "wrong"` is known (the `burned` toast distinguishes `penalty` true/false); `HowToPlayDialog` step 3 documents repeat attempts, private peek + penalty, irreversible No match and the 20 s window.
- Practice/local client migrated to the new actions/views/bot policy; still strictly in-process.

**Tests & docs**
- Added Phase 7 regression coverage in `engine.test.ts`, `abilities.test.ts`, `view.test.ts`, `game-ui.test.ts`, and four socket tests in `integration.test.ts` (repeated wrong attempts + private reveal + penalty + `finishMatching` irreversibility; rapid double-burn `STALE_VIEW`; late action refused after timeout broadcast; reconnect mid-window progress; two players burning independently).
- Updated `IMPLEMENTATION_PLAN.md` (§11a, §12 A3/A17/A21/A23/A24/A25, §14 gotchas, contracts), `AGENTS.md`, and this document. v1 marked in the plan header; this file converted to Change Log & Notes.

**How to test personally:** open app → **Play with bots** → Start game. Tap cards to peek; draw pile → select hand card → "Swap with this card" or Discard; in a match window tap matching cards repeatedly, make a wrong tap (private peek then penalty), tap **No match** and watch `n/m done`; open Game menu for invite/help/activity/Leave; check toasts on mobile, drawer at desktop `≥1024`, peek announcement at setup/Jack.

---

## Open decisions (confirm with product)

1. **Rules defaults implemented:** empty center pile wrong guess → `penalty: false` (no penalty card); at most 6 penalty cards per player per match window (secret cap; further wrong guesses still reveal privately with `penalty: false`), so `matchAttempts` can still exceed the grid's 20-card deal length but growth is bounded; drawn-card swap is two-step (select hand card → "Swap with this card") rather than instant; queen swap uses a compact confirm bar ("Swap cards" / "Skip") rather than auto-commit on the second pick; the UI scrolls >20-card grids / the mobile queen picker rather than clipping.
2. **Layout reference:** the UNO Online reference and a matching Figma frame were inaccessible in this environment; the table-centric composition is structural (no sidebar, essentials only) rather than an exact frame match. Desktop activity drawer is deliberately `lg` (≥1024) so it cannot overlap the hand at tablet widths. Product sign-off against a reference/PNG export is still needed.
3. **Table overlay timing:** 2.2 s auto-dismiss, first `pointerdown`/`keydown` dismisses without blocking the tap; shown at `setupPeek` and `awaitPeek` whenever the viewer has tokens (peek count always in the copy), at `awaitQueenSwap` for everyone with the resolver named, and on the `dutchCalled` event ("Dutch Call!"). Rendered by `GameBoard`, not the keyed `GameSurface`.
4. **Practice bot strength:** bots now remember every card they legitimately saw (setup/Jack/private wrong-match reveals) and burn it after the reveal window, so matches actually happen; after a successful burn they press "No match" immediately; they still always discard the drawn card, decline queen swaps, and hold "No match" 2.5 s only when they matched nothing. Difficulty is intentionally gentle (they are a practice partner, not a solver) — raise it only with product sign-off.
5. **`STALE_VIEW` noise suppression:** a `STALE_VIEW` within 2 s of the viewer's own burn is suppressed as UI noise (pending lock still clears); relies on client/server clocks being close for that window.
6. **Deploy compatibility:** action/event renames (`finishMatching`, `matchDone`, `gridVersion`) are breaking; frontend + game server must deploy together.
7. **Verification still manual:** no browser automation was available, so 360×640–430×932 one-screen fit, keyboard/focus return, reduced-motion and animation timing were not screenshot-verified; smoke-test in a browser. Sound remains out of scope.
8. **Phase 8 Step 1 focus mode (confirm after device test):** no Figma frame; approved divergence is `DrawnCardFocus` scrim/elevated hand+timer, min(60vw, 320px) focus card clamped to the header/hand band, `"4 of hearts, 4 points"` copy, Swap/Discard docked above the hand, desktop pointer tilt. `/dev/cards` is intentionally shipped in production (noindex) for device testing. Step 2/3 (flights, gap-close timing) wait for user testing sign-off.

---

## Notes for the next agent

- Engine purity holds: `src/game/**` has no `Date.now()`, `Math.random()` or I/O; ESLint enforces the import boundary. Keep per-player projection in `transport.broadcastViews` and never serialize hidden values or peeked card ids.
- `matchAttempts`/`matchDoneBy` are cleared on window close, turn advance, game end and rematch — if you add a step transition, clear them there too. `MAX_PENALTIES_PER_WINDOW` is derived from `matchAttempts`, so that clearing also resets the cap; do not move the counter to player state unless you also reset it on every window open/close.
- Bots (`src/lib/client/bot-policy.ts`) may only read their own `projectView` plus their own `known` memory; never hand them a state or a card id. Their memory is reconciled by `myGridVersion`, so any new grid mutation must bump `gridVersion` (or bots will burn a slot they never saw). `setBotCount` lives on `LocalGameClient` only — the socket client must not implement it.
- `GameSurface` is keyed on step identity (`stepKind`, turn player, deadline, resolver, match rank/deadline), so interaction state resets naturally; `pendingView === view` is the in-flight action lock and `client.onError` clears it. `CardFlightLayer` must stay in `GameBoard` (not inside the keyed `GameSurface`) or event-driven flights are cancelled by the step remount.
- Card flight anchors: piles/opponent seats use `data-pile` / `data-seat-player`; the viewer's own seat fallback is `data-own-hand` (there is no own `data-seat-player`). Every own grid slot still exposes `data-card-player`/`data-card-index`.
- `ActivityDrawer` only renders inside `GameSurface` (not on the results screen); `toastNode` renders over both board and results.
- Motion: **card choreography uses Motion** (`motion/react`) — shared `<Card>` owns flip/lift/layout, `DrawnCardFocus` owns draw→focus flight/tilt; all timings live in `src/components/card/card-motion.ts`; wrap roots in `<MotionConfig reducedMotion="user">`. Other overlays stay Tailwind-authored: define new animations only as `--animate-*` + `@keyframes` inside `globals.css` `@theme`, then use `animate-*` **plus `motion-reduce:animate-none`** on the element; transitions use `transition-*` **plus `motion-reduce:transition-none`**. There is no global reduced-motion CSS guard — `src/app/motion-contract.test.ts` fails the suite if a Tailwind site animates without the paired variant or if raw CSS keyframes/declarations sneak in (it permits Motion `transition={…}` props).
- `Card` is the only shared card component: pass `cardId` (never a grid index as key/layoutId), and `face: null` for hidden cards so face art never mounts. `DrawnCardFocus` and the focus geometry live outside the step-keyed `GameSurface`; `pendingDrawView`/`pendingView` live in `GameBoard` and lock inputs during the entrance/pending action. `StatusStrip` no longer has a drawn-card chip; the center piles have no drawn slot. `/dev/cards` is the mock-table lab, intentionally reachable in production. Step 2 will add Motion discard/swap/opponent flights and retire `CardFlightLayer`/`card-flights.ts`; Step 3 adds hand gap closure (`layout` on `<Card>` is already wired).
- `IMPLEMENTATION_PLAN.md` is frozen at v1 except for architecture/contract/rule changes (see the update rule at the top of the plan); all other changes belong in this file's Change log.
- `AGENTS.md` carries an auto-generated Next.js agent-rules block appended by `next dev`; keeping it committed keeps the tree clean.
