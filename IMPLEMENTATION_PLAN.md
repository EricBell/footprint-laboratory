# Footprint Lab — Implementation Plan

This splits the architecture in `HANDOFF.md` into **23 chunks**. Each chunk is one GitHub issue and one branch/PR, sized for one working session. Each one leaves the app building, its tests passing, and something you can run or check.

Section numbers like "§6.2" refer to `HANDOFF.md`. Requirement numbers like "R11" refer to section 8 of the requirements doc.

## How to work a chunk

1. Open the issue first: `gh issue create --title "<chunk title>"`, with the chunk's scope and "Done when" list as the body. Note the issue number.
2. Create the branch `chunk-NN-short-name` off `master`.
3. Build only what the chunk's scope lists. Anything else becomes a new issue or goes to a later chunk.
4. Pass the chunk's "Done when" list, plus `npm run lint && npm run typecheck && npm test`.
5. Commit with `Fixes #N`, and push or open the PR only when the user asks.
6. After the merge, update the status table at the bottom of this file.

**Review checkpoints** (marked ★): stop and have the user look at the running app before going on. These are the points where a wrong direction is cheapest to fix.

## Dependency map

```
01 Scaffold
 └─02 Engine primitives
    └─03 Tape + generator v0
       └─04 Worker + bootstrap
          └─05 Bar builder + strip
             ├─06 Footprint marks
             └─07 Chart engine skeleton
                └─08 Footprint rendering ★ ──┐
                   └─09 TTG chrome (static)  │ (08 needs 06)
                      └─10 Clock + controller
                         └─11 Live playback UI ★
                            ├─12 Settings dialog + Layers panel
                            │   └─13 Display modes, zones, Auto multiplier
                            ├─14 EMA, VWAP, ORH
                            │   └─15 Support / resistance ★
                            └─16 Market events
                               └─17 L3 generation
                                  └─18 Bubbles + dialogs ★
11 ─► 19 Trading core ─► 20 Trading UI + persistence ★
16 + 20 ─► 21 Drills
20 + 16 ─► 22 Session records + replay ★
all ─► 23 Fidelity + platform pass ★
```

After chunk 11, the three branches (settings 12–13, indicators 14–15, market 16–18) are independent and can be built in any order. Trading (19–20) needs only chunk 11.

---

## Phase A — Foundation

### 01 · Scaffold the project
- **Depends on:** none
- **Scope:**
  - Vite + React 18 + TypeScript (strict) and Zustand.
  - Vitest, ESLint + Prettier, and `npm run lint | typecheck | test | start`.
  - `start.sh` and `start.cmd`.
  - The folder skeleton from §3, with an empty `index.ts` in each folder.
  - Layering rules enforced with ESLint `import/no-restricted-paths`: `engine` imports nothing from the app, `analytics` imports only `engine`, and so on.
  - A GitHub Actions workflow that runs lint, typecheck and test. SpreadLab had no CI.
  - Copy the 8 figures from the .odt into `docs/reference/` (`fig1-chart.png`, etc.).
- **Done when:**
  - `npm start` opens a dark placeholder page at localhost:5173.
  - `npm test` runs one sample test.
  - A deliberate `engine → ui` import fails lint.
  - CI passes on the PR.

### 02 · Engine primitives: RNG, time, symbols
- **Depends on:** 01
- **Scope:**
  - `rng.ts`: sfc32, string-to-seed hashing, and `substream(seed, name)`.
  - `time.ts`: RTH constants, sec ⇄ hh:mm:ss, and weekday dates counting back.
  - Tick ⇄ dollar helpers.
  - `symbols/schema.ts` (zod), `spy.json` (§12) and the `symbols/index.ts` registry.
  - `version.ts`.
- **Done when:**
  - The same seed and substream give the same sequence.
  - Different substream names give different sequences.
  - `spy.json` validates.
  - A broken fixture JSON fails with a readable message.
  - A test validates every `symbols/*.json`.

### 03 · Tape and generator v0
- **Depends on:** 02
- **Scope:**
  - `tape.ts`: a columnar builder and `secIndex`.
  - `pricePath.ts`: a mean-reverting random walk in ticks, with volatility scaled by the intraday curve.
  - `flow.ts`: volume from the curve, spread over the levels traded each second, with bid/ask split by move direction plus noise.
  - `session.ts`: days −5…0 chained close-to-open.
  - Still no events and no L3.
- **Done when:**
  - Determinism: the same seed gives the same tape hash.
  - Invariants: sorted rows, no zero rows, and each day starts near the previous close.
  - All 6 days generate in under 2 s in Node.
  - A rough calibration check: 3min volume is the right order of magnitude (§5.2, loose ranges for now).

### 04 · Worker and session bootstrap
- **Depends on:** 03
- **Scope:**
  - `engine/worker.ts`, with a typed message protocol and transferable typed arrays.
  - A main-thread `generateSession(seed, symbol)` promise.
  - A `session` store.
  - A loading screen.
  - A temporary debug panel showing seed, rows, generation ms and the last price.
- **Done when:**
  - Opening the app generates a session in the worker without freezing the page.
  - The debug panel shows the numbers.
  - Entering another seed regenerates the session.

## Phase B — Analytics core

### 05 · Bar builder and strip
- **Depends on:** 04
- **Scope:**
  - `analytics/bars.ts`: bars for tf ∈ {1,3,5} and tickMult ∈ {1,2,4,5,10,20}.
    - `buildClosed(upTo)`
    - `updateForming(sec)` (incremental)
    - a cache keyed by (tf, mult)
  - `strip.ts`: Vol, Δ, Δ%, CVD (resets at each day's RTH open), Max and Min (per-row delta, R16).
- **Done when:**
  - Tests: a 3min bar equals the merge of its three 1min bars (OHLC, rows, Δ).
  - Σ row volume equals bar volume.
  - CVD equals the running Σ of Δ.
  - Building the forming bar step by step gives the same result as building it all at once.
  - Changing tickMult regroups rows correctly.

### 06 · Footprint marks
- **Depends on:** 05
- **Scope:**
  - `analytics/footprint.ts`: POC with the tie rule, buy/sell diagonal imbalances (zero handling, min vol), big cluster, UA, EXH (< 25%), stacked zones with mitigation (§6.2).
  - A `FootprintSettings` type with Figure 6 defaults, kept in `analytics/`.
- **Done when:** fixture tests pass for every rule in §6.2, including:
  - Figure 1, 14:15: EXH at the high.
  - Figure 1, 14:21: a 16.4K vs 4.1K buy imbalance.
  - Max − Min arithmetic.
  - The Figure 7 case: UA disappears when the new high trades on one side only.
  - A zone survives a partial retrace and ends on a full trade-through.

## Phase C — Static chart

### 07 · Chart engine skeleton
- **Depends on:** 05
- **Scope:**
  - `chart/ChartEngine.ts`: canvas, DPR handling, resize, and on-demand rAF rendering.
  - `viewport.ts`, `scales.ts`, `theme.ts` (colors sampled from fig1) and `format.ts` (336 / 4.5K / 130.0K / 1.1M / "-").
  - Grid, price axis, time axis, plain OHLC candles, and volume bars behind them.
  - Wheel zoom and drag pan.
  - Shows history days plus day 0 at a fixed revealed time.
- **Done when:**
  - Candles render crisp at 100% and 150% scaling.
  - Zoom and pan are smooth.
  - `format.ts` has unit tests.

### 08 · Footprint rendering ★
- **Depends on:** 06, 07
- **Scope:**
  - Bid×Ask cells with proportional shading.
  - The POC gold box.
  - Green/red imbalance numbers.
  - UA (yellow) and EXH (purple) tags.
  - The thin price bar to the left of each grid.
  - The strip under the chart (Vol, Δ, Δ%, CVD, Max, Min).
  - The symbol watermark.
  - Visible bars only.
- **Done when:**
  - At a fixed seed and time on 3min with ×2, the chart reads like Figure 1 side by side.
  - Text stays legible, and cells disappear cleanly when zoomed out too far.
- **★ Checkpoint:** the user compares it with Figure 1 before the chrome is built around it.

### 09 · TTG chrome, static
- **Depends on:** 08
- **Scope:**
  - `ui/ttg/TopBar` (SPY, Compare, last price, timeframe dropdown, Footprint, LIVE badge, Layers and More buttons).
  - `InfoRow` (OHLC + Vol, follows the hovered candle).
  - `IndicatorTags` (Chart Patterns static, EMA, VWAP).
  - `BottomBar` (date ranges, clock, RTH, %, log, auto; zoom/scroll/reset/Live buttons).
  - The last-price tag on the price axis.
  - Shown-only controls look real and do nothing, with a "Not in this version" tooltip (R4).
- **Done when:**
  - The full layout matches Figure 1.
  - The timeframe dropdown switches 1/3/5 on the static chart.
  - The zoom, scroll and reset buttons work.

## Phase D — Live

### 10 · Session clock and playback controller
- **Depends on:** 09
- **Scope:**
  - `playback/clock.ts`: market time from wall time, pause and resume, `speed` (only 1).
  - `controller.ts`: a 1 Hz tick that processes every second in `(lastT, T]` in order, with a subscriber API (bar builders now, fills and drills later) and a `visibilitychange` re-sync.
  - **Decide open question 2** (auto-pause when hidden). The default is no.
- **Done when:**
  - Unit tests with a fake clock: pause holds market time still.
  - Jumping the wall clock 10 minutes delivers 600 seconds, in order, exactly once.
  - Subscribers run in a fixed order.

### 11 · Live playback UI ★
- **Depends on:** 10
- **Scope:**
  - Wire the controller to the bar builders and the chart.
  - The forming candle starts with one row and grows every second, with the gold box, imbalances and tags changing live (R11).
  - The countdown under the last-price tag.
  - Live button and auto-follow. Panning away turns auto-follow off.
  - The clock shows market time.
  - LIVE / PAUSED badge.
  - `ui/lab/SessionPanel`: session number (new / enter), Start, Pause, Resume and Stop, speed select (only "1min (real time)"), end at 16:00.
  - Remove the debug panel from 04.
  - **Decide open question 7** (start-time picker). The default is 09:30, picker optional.
- **Done when:**
  - A session plays in real time on 1/3/5min.
  - Switching timeframe mid-session doesn't change the market.
  - A backgrounded tab catches up correctly.
  - The same session number replays the same candles.
- **★ Checkpoint:** the user runs a live session for 10–15 minutes.

## Phase E — Settings and indicators

### 12 · Footprint Settings dialog and Layers panel
- **Depends on:** 11
- **Scope:**
  - `persistence/db.ts` (IndexedDB via `idb`).
  - A `settings` store, persisted.
  - `FootprintSettingsDialog` with every control from Figure 6: ratio slider and number box in sync (1.5–5.0, step 0.1), min imbalance vol, big cluster vol, stacked toggle, min stacked levels, UA, EXH, CVD row, Min/Max rows, Reset to Figure 6 defaults.
  - `LayersPanel` (Figure 5).
    - Working rows: NL3 toggle (no effect until 18), Marker Layout (stored), Candle Vol/Delta Strip, Pro Footprint Settings → opens the dialog.
    - All other rows are shown only.
- **Done when:**
  - Every control changes the chart immediately.
  - Settings survive a reload.
  - Reset restores Figure 6.

### 13 · Display modes, zones and Auto multiplier
- **Depends on:** 12
- **Scope:**
  - Cell display modes Delta, Volume (histogram) and Profile.
  - Tick multiplier buttons, including Auto (§6.1).
  - Stacked-zone rendering, extending right until mitigated.
  - Big-cluster highlight.
- **Done when:**
  - All 4 modes render legibly.
  - Auto picks a readable multiplier as you zoom.
  - Zones appear, extend and end as in §6.2 during live play.

### 14 · EMA, VWAP and ORH
- **Depends on:** 11
- **Scope:**
  - `indicators/ema.ts`, `vwap.ts` and `orh.ts`, with live last points.
  - EMA line (green), VWAP line (pink), ORH cyan dashed line with label from 09:45.
  - Indicator tag show/hide, settings (EMA period) and remove.
  - Values shown in the tags.
- **Done when:**
  - Unit tests check EMA against a reference calculation, VWAP against Σ(p·v)/Σv from the tape, and ORH as the max of 09:30–09:44:59.
  - The lines update live.

### 15 · Support and resistance ★
- **Depends on:** 14
- **Scope:**
  - `indicators/levels.ts` (§6.3): swing turns, hit counting with the tolerance, clustering, ≥ 3 hits, the 3 nearest above and below.
  - Recompute at each 1min close.
  - SUP/RES teal dashed lines with labels, flipping as price crosses.
  - **Decide open question 8** (reversal ticks). The default is 10.
- **Done when:**
  - Fixture tests: staying at a level counts as one hit, and a near-miss within $0.02 counts.
  - Levels exist when the session starts, thanks to the history days.
- **★ Checkpoint:** the user judges whether the levels look like levels a trader would draw.

## Phase F — Market realism

### 16 · Market events and the answer key
- **Depends on:** 11
- **Scope:**
  - `dayPlan.ts`: regimes and an event schedule.
  - `events/`: absorption, exhaustion, iceberg defense and breakout, each shaping the price path and flow (§5.1).
  - The `MarketEvent` log with `facts` and `revealSec`.
  - Bump `GENERATOR_VERSION`.
  - Full §5.2 calibration tests over 50 seeds.
  - A dev-only toggle (behind `?debug`) that draws event spans, so the events can be tuned by eye. It is not part of the trainee's UI.
- **Done when:**
  - Each event type produces its textbook footprint signature in the debug view.
  - The calibration tests pass.
  - Determinism still holds.

### 17 · Level 3 order generation
- **Depends on:** 16
- **Scope:**
  - `generator/l3.ts`:
    - institutional clusters (500/600 clips)
    - icebergs from iceberg-defense events (2,000 clips, mixed sides)
    - crosses (half to each side, scattered with no link to outcomes)
  - All of it carved from the flow, topping up the flow where needed (§5.1 step 4).
- **Done when:** invariant tests pass:
  - L3 shares at each level-second are no more than the tape's.
  - Crosses leave Δ unchanged.
  - Bar volumes still equal Σ rows.
  - Iceberg groups match the Figure 4 pattern (refills within seconds).

### 18 · Bubbles and order dialogs ★
- **Depends on:** 17, 12
- **Scope:**
  - `analytics/bubbles.ts`: grouping plus the 3 marker layouts.
  - Bubble rendering: red ▼, green ▲, cyan ◆, gray cross marker.
  - Hit testing.
  - `BubbleDialog`: title by kind, `@ price · ×count (total)` header, the latest 6 rows.
  - The NL3 toggle in Layers now works (R7, R17, R22–R24).
- **Done when:**
  - Bubbles appear live and match Figures 2–4 in look.
  - Clicking one opens the right dialog.
  - Switching layout regroups the bubbles.
- **★ Checkpoint:** the user reviews whether the order flow feels realistic.

## Phase G — Trading

### 19 · Trading core
- **Depends on:** 11
- **Scope:**
  - `trading/`: account (starting balance, reset, commission), orders (market, limit, stop; day time-in-force; shorting), the synthetic quote, fills (§10 rules including the queue model), buying power, P&L (average price, open/closed), and flattening at 16:00.
  - Subscribes to the controller.
  - **Decide open questions 3–5** (buying power, commissions, limit fill rule).
- **Done when:** unit tests cover:
  - each order type's fill
  - short P&L
  - a limit fill at the price only after the queue volume is used up
  - stops triggering in order during a 10-minute catch-up
  - rejection over buying power
  - the end-of-day flatten

### 20 · Trading UI and persistence ★
- **Depends on:** 19, 12
- **Scope:**
  - `ui/lab/TradeTicket` (buy/sell, size, order type, price), `Positions` (open P&L live), `TradeList`, and `AccountSettings` (starting balance, reset with a confirm).
  - Entry/exit markers on the chart.
  - The account and trades persisted in IndexedDB.
  - `exportImport.ts` (a JSON backup of all stored data).
- **Done when:**
  - You can trade a live session end to end.
  - The numbers reconcile (equity = cash + open P&L).
  - Data survives a reload.
  - Export, wipe, import restores everything.
- **★ Checkpoint:** the user trades a session.

## Phase H — Training

### 21 · Pause-and-ask drills
- **Depends on:** 16, 20
- **Scope:**
  - `training/drills.ts`: the scheduler, with "nothing notable" decoys mixed in.
  - `questions.ts` and `explanations.ts`: templates filled from `facts`.
  - `DrillModal`.
  - Highlighting the relevant candles.
  - Drills on/off in the SessionPanel.
  - Scores stored.
  - **Decide open question 6** (drill frequency).
- **Done when:**
  - Drills pause the clock and resume it correctly.
  - The answers match the event log.
  - A test confirms no explanation template cites a cross as a reason.

### 22 · Session records and replay ★
- **Depends on:** 20, 16
- **Scope:**
  - `SessionRecord` saved at Stop or 16:00 (§11).
  - A session history list.
  - `training/replay.ts`: regenerate from the seed, warn when the generator version doesn't match, REPLAY badge.
  - Overlays: event spans with labels, your trades, drill answers.
  - **Decide open question 1.** The default is a "jump to next mark" button in replay only.
- **Done when:**
  - A finished session replays with identical candles.
  - The events and trades are marked correctly.
  - Live sessions stay real time only.
- **★ Checkpoint:** the user reviews a replay.

## Phase I — Finish

### 23 · Fidelity and platform pass ★
- **Depends on:** all
- **Scope:**
  - A theme and spacing pass against `docs/reference/`.
  - A Playwright screenshot baseline at a fixed seed and time.
  - Run checks on Windows 11 (native Node) and Linux.
  - README run instructions.
  - `OVERVIEW.md` in the same format as SpreadLab's.
  - Remaining shown-only gaps.
- **Done when:**
  - `start.cmd` works on Windows 11 and `start.sh` on Linux.
  - The screenshot test passes in CI.
- **★ Checkpoint:** final review.

---

## When each open question must be answered

| HANDOFF §15 question | Needed by |
|---|---|
| 1 Replay jump-to-mark | 22 |
| 2 Auto-pause when hidden | 10 |
| 3 Buying power | 19 |
| 4 Commissions | 19 |
| 5 Limit fill rule | 19 |
| 6 Drill frequency | 21 |
| 7 Start-time picker | 11 |
| 8 S/R reversal ticks | 15 |

## Status

| Chunk | Issue | State |
|---|---|---|
| 01 Scaffold | — | Not started |
| 02 Engine primitives | — | Not started |
| 03 Tape + generator v0 | — | Not started |
| 04 Worker + bootstrap | — | Not started |
| 05 Bar builder + strip | — | Not started |
| 06 Footprint marks | — | Not started |
| 07 Chart engine skeleton | — | Not started |
| 08 Footprint rendering ★ | — | Not started |
| 09 TTG chrome | — | Not started |
| 10 Clock + controller | — | Not started |
| 11 Live playback UI ★ | — | Not started |
| 12 Settings dialog + Layers | — | Not started |
| 13 Display modes, zones, Auto | — | Not started |
| 14 EMA, VWAP, ORH | — | Not started |
| 15 Support / resistance ★ | — | Not started |
| 16 Market events | — | Not started |
| 17 L3 generation | — | Not started |
| 18 Bubbles + dialogs ★ | — | Not started |
| 19 Trading core | — | Not started |
| 20 Trading UI + persistence ★ | — | Not started |
| 21 Drills | — | Not started |
| 22 Session records + replay ★ | — | Not started |
| 23 Fidelity + platform ★ | — | Not started |
