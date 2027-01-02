# Footprint Lab — Architecture Handoff

This was the build plan for the Footprint Lab, and all 23 chunks of it are built. Read **Current state** first. The numbered sections are the design; where they differ from the **As built** notes or the code, those win.

- **Source requirements:** `C:\Users\Eric\Documents\Footprint_Lab_Requirements_v4.odt` (in WSL: `/mnt/c/Users/Eric/Documents/Footprint_Lab_Requirements_v4.odt`; a copy is in the repository root). It has 8 figures. Figure 1 (the SPY 3min chart), Figure 6 (Footprint Settings) and Figure 7 (a candle as it develops) are the main visual references.
- **Figures:** the 8 figures are in `docs/reference/`, so the .odt is not needed to check the look. (It was not reachable from the Linux machine used for chunks 05–09.)
- **Workflow rule:** for every feature or fix, open a GitHub issue first, **wait for the user's approval**, then implement on a branch and commit (`Fixes #N`). Push, open a PR and merge only when the user asks. The issue lists the choices made ("change before approving"). Before pushing, mark the work done here and in the plan's status table, on the same branch.

## Current state (2027-01-02)

| Done and merged | Issue |
|---|---|
| Chunks 01–16: scaffold, engine, worker, bars and strip, footprint marks, chart engine, footprint rendering, TTG chrome, clock and playback controller, live playback UI, Footprint Settings and Layers, display modes, zones and Auto multiplier, EMA, VWAP and ORH, support and resistance, market events and the answer key | #2, #4, #6, #8, #10, #12, #14, #22, #26, #28, #32, #36, #39, #41, #43, #46 |
| Vertical drag and price-axis stretching | #15 |
| Drag the time axis to scale it | #19 |
| Generator: less balanced bid/ask split | #17 |
| Generator: realistic volume at candle extremes | #23 |
| Auto-fit today's bars while they are on screen | #33 |
| Playback speed, 0.5× to 30× | #30 |
| Favicon | #50 |
| Price reacts to support and resistance | #59 |
| `?debug` labels each level line with hits and strength | #60 |
| Support and resistance as zones | #62 |
| Chunk 17: Level 3 orders | #64 |
| Chunk 18: Bubbles and order dialogs | #67 |
| Chunk 19: Trading core, 0DTE options | #69 |
| Chunk 20: Trading UI and persistence | #71 |
| Flatten button | #72 |
| Generator version shown in the session panel | #52 |
| Auto button shows the row size it picked | #54 |
| App version 1.0.0, shown in the session panel | #57 |
| Layers dropdown colors (`docs/reference/layers-dropdown.png`) | #56 |
| Chunk 21: Pause-and-ask drills, and drills on demand | #75 |
| Chunk 22: Session records and replay | #77 |
| Chunk 23: Fidelity and platform pass | #79 |
| Stops and targets that could not work are refused | #73 |
| Crosshair with price and date tags | #83 |
| Opening range low (ORL) line | #85 |
| Lab settings dialog and ORB end time | #86 |

- **In progress:** nothing. `master` is merged and CI passes.
- **Next:** nothing approved is left to build. The plan (`IMPLEMENTATION_PLAN.md`) is complete.
- **Waiting for approval:** #90 (real data, step 1) and #34 (case replay). The user has said not to approve #90 yet.
- **Real data (discussed 2027-01-02):**
  - Goal: practise on real price action. This reverses the requirements' "no real data" (§2, "Not copied"). The user is frugal: no paid tick data for now.
  - Steps: (1) #90, a day-file format here and a personal fetch tool outside this repo; (2) play a real day: price follows real 1-minute bars, seconds and order flow generated; (3) drills on real days, planting order flow only where the real price fits; (4) replay the user's past trades. Steps 2–4 have no issues yet.
  - Bars have no volume by price or side, so a real day's footprint cells would still be generated.
  - 1-minute history seems to reach back only about 30–48 days (web sources, untested), so older bars are lost until #90 is built.
  - No MCP server for now; keep the fetch code a library so one can be added.
  - The repo is public: don't name the user's brokerage in files, issues or commits.
- **★ Checkpoints:**
  - Chunk 20 (trade a session): passed.
  - Chunk 22 (review a replay): open.
  - Chunk 23 (run `start.cmd` on Windows 11, final review): open. CI shows that `start.cmd` serves the app, not how it looks or behaves on the user's machine.
- **Never reproduced:** a correctly placed SPY stop that did not fire (noted on #73). A level typed on the Positions tab without pressing Set would explain it; the tab now says "Not set yet".
- **Waiting on the user's eye:** the four event signatures in `?debug` (chunk 16). The fainter forming-candle zone (chunk 13) was never confirmed on screen. The user accepted how the S/R zones look (#62).
- **S/R zones and reactions (#59, #62):** zones come from 3-minute candle wicks (§6.3); price holds, false-breaks or breaks out at them. Settings are in `symbols/spy.json`, edited by hand; bad values are rejected with a message in the lab panel. `SessionData.reactions` records each one (`?debug` shades them in orange). About 7 a day; daily volume about 7% over target. Defaults were measured, not given: a wick of 5+ ticks is a touch, minor 5 touches, major 12 (the first 3 and 5 made nearly every price a major level).
- **Open issues, on hold:** volume calibration against real charts (#31) and iceberg tuning (#66), both waiting on real samples; case replay from a chart image (#34), not approved. #90 is described above.
- **Crosshair (#83):** `chart/crosshair.ts` decides what shows, `chart/layers/crosshair.ts` draws it, over everything else.
- **Decided against:** changing the UA rule to one-sided extremes (#48, closed). UA stays "both sides traded at the high or low" (§6.2).
- **Trying things out:** pick 30× in the lab panel to reach later market time quickly; **Drill now** shows an event without waiting; add `?debug` to the address to see them all.
- **Checking in a browser:** the user often has the app running on port 5173 with saved data. Leave it running and use another port (`npx vite --port 5199 --strictPort --bypass-lock`), which has its own storage.
- **Checks:** `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:screen`. The 2 s generation budget is timed only in CI on Linux.
- **Generator version:** 0.7.0.
- **App version:** 1.12.0 (`package.json`). Bump it on each merged change: patch for a fix, minor for a feature or chunk (`npm version <v> --no-git-tag-version`).
- **Run it:** `npm ci && npm start` (http://localhost:5173). `npm run session -- <seed>` prints a session's numbers and first candles.
- **Known gaps:**
  - At 1280×800, 5min candles can be too short for cell numbers at the default view (the Auto multiplier is the fix; the default stays 2).
  - A few SUP/RES pairs sit $0.03–0.04 apart.
  - A page reload during a session leaves no history record.
  - Iceberg and exhaustion candles tag EXH on about 30% of highs and lows (about 17% elsewhere); the overall rate is in range.
- **As built (chunks 10–12, where it adds to the sections below):**
  - `playback/`: `SessionClock` and `PlaybackController`; subscribers run in the stages bars → fills → drills → view. `state/playback.ts` owns the controller and resets on a session load.
  - Every session starts at 09:30. Before Start only the history days show. Badge: READY, LIVE, PAUSED, ENDED. No auto-pause when hidden.
  - Sideways drag or scroll stops following the newest bar; the Live button resumes. Auto-fit fits only today's bars while any are on screen (at least 40 ticks).
  - Settings and layers are saved in IndexedDB (`persistence/db.ts`, `state/settings.ts`). Both popups open on the left so the live candle stays visible.
- **As built (#59, #62):**
  - The zone calculation is in `engine/zones.ts`; `analytics` re-exports it, so chart and generator share it. It replaced the swing-turn levels (`reversalTicks` is gone).
  - The price path is made on demand as the flow reaches it, so zones come only from earlier candles. The day's volume scale is fixed beforehand from the day without reactions.
  - A reaction needs price to come within 5 ticks of the near edge from at least 20 ticks away, room before the next event, 5 minutes since the last reaction, and no reaction at that zone in the last 30 minutes. Other approaches are left to chance, so price also passes through zones freely.
  - Overlapping zones: the one with most touches keeps its edges and takes the others' touches.
  - Symbol settings are read on first use, not at import, so a bad file shows on screen.
- **As built (chunk 23):**
  - Inter is bundled (`@fontsource-variable/inter`); auto-fit keeps prices below the measured header; one and a half empty bar slots sit right of the newest bar.
  - `npm run test:screen` (`e2e/chart.spec.ts`, baseline made on Linux) fakes the clock. CI runs it, and runs lint, tests, build and the start script on Linux and Windows.
- **As built (chunk 22):**
  - `state/history.ts` records each run when it ends (key `history`, latest 100, in the backup, cleared by wipe and account reset).
  - A replay has its own session store and playback store, so the live session waits untouched. `PlaybackController` takes `endSec` and has `jumpTo` for Next mark.
  - `ui/lab/ReplayPanel.tsx` replaces the session controls; event names on the chart open their explanation.
- **As built (chunk 21):**
  - `training/drills.ts` plans a session's drills from its number (`planDrills`) and picks practice ones (`practiceDrill`); `explanations.ts` fills the reasons and never tells how the move ended.
  - `state/drills.ts` subscribes in the `drills` stage and calls `PlaybackController.hold()`, which stops on that exact second. It locks trading (`new` orders while a scheduled drill is open, `all` during practice). Answers and the switch are saved (key `drills`) and are in the backup.
  - Drill now generates another session in the worker; the chart shows it while the live one waits, paused.
- **As built (chunk 20):**
  - `state/trading.ts` owns the account and each run's broker (subscribed through `playback.onRun`), publishes a copy for drawing and saves it after every batch and action (key `trading`). A run ending by Stop or a session load closes positions; ones left open by a reload are booked at the last saved quote on the next load, and the browser warns first.
  - `ui/lab/TradeWindow.tsx` is the floating window (chain and ticket, positions, history, account with backup); `TradeSummary` sits in the sidebar. `chart/trades.ts` puts entries, exits, stops, targets and strikes on the chart.
  - Flatten (a position) and Flatten all close at market; they are on the Positions tab and in the sidebar.
  - Reset, import and wipe need the session stopped.
- **As built (chunk 19):**
  - `trading/pricing.ts`: 0DTE chain and quotes (Black-Scholes, no rates), settings in `options` in `spy.json`. Premiums and money are whole cents.
  - `trading/broker.ts`: market and limit orders on long options and verticals, stops and targets on the underlying or the net premium, fills and settlement per second. Net prices are signed (credit negative). Buying power is cash.
  - `trading/account.ts`: balance, commission per contract per leg, trade list, reset. No screen and no saving yet (chunk 20).
- **As built (chunk 18):**
  - `analytics/bubbles.ts` groups revealed orders per candle and group. An iceberg shows from its third fill and takes in institutional orders at its price while it is there, as in Figure 4.
  - `chart/bubbles.ts` places the markers (At Price, Stacked, 1 Per Bar) and hit-tests them; `chart/layers/bubbles.ts` draws them; `ui/ttg/BubbleDialog.tsx` shows the latest six orders, executed ones only.
- **As built (chunk 17):**
  - `generator/l3.ts` runs after the tape is built, only at prices that traded, adding volume where short. Where price goes is decided in the scripts.
  - Institutional clusters: `largeOrders.clustersPerHour` outside scripted spans, plus 1–3 in each event and zone reaction.
  - Icebergs are resting limit orders, a simplified Nasdaq reserve order (Rule 4703(h)): `SessionData.icebergs` holds total, executed, visible, hidden, cancelled and ending; their fills are in `l3` under the order's side (a buy iceberg's shares are in the bid column). The queue ahead of each slice is estimated, as the tape has no order book. Settings: `iceberg` in `spy.json`.
  - Iceberg defenses end held, filled or cancelled (60/25/15); filled or cancelled ones let price through, so the event's `direction` is then the break. A quarter of zone reactions have an iceberg, drawn without looking at the outcome; those reactions open the same way whatever happens next.
  - A cross is two records (buy and sell halves) with one `groupId`, always added volume.
  - Nothing shows on the chart until chunk 18; `npm run session -- <seed>` lists today's large orders.
- **As built (chunk 13):**
  - Imbalance colors appear in Bid×Ask only; POC, UA, EXH, big cluster (white box) and zones appear in every mode. Zones also show over plain candles.
  - A mitigated zone stays, ending at the candle that crossed it. A zone from the forming candle is fainter and can disappear.
  - Profile mode is bid and ask bars around a center line, with no numbers.
- **As built (chunk 14):**
  - EMA runs across the history days into today; VWAP is today only, from exact tape prices. ORH and ORL (#85) are faint and labeled `ORH forming` / `ORL forming` until the range ends (09:45 unless changed, #86).
  - The lines don't affect auto-fit. The ORH label moves left of the newest bar rather than cover it.
  - A removed tag leaves a `+ EMA` / `+ VWAP` chip. Indicator choices are saved; Reset to Defaults leaves them alone.
- **As built (chunk 15):**
  - `analytics/indicators/levels.ts`, on closed 1-minute bars whatever the chart's timeframe; recomputed when one closes. Turn size is `reversalTicks` (20), grouping `levelHitTolerance` (2), both in `spy.json`.
  - 3 levels each side of the last price, always on. Where the price started isn't a turn, and nor is an extreme not yet confirmed.
- **As built (chunk 16):**
  - `generator/dayPlan.ts` (regimes of 30–90 min, event schedule) and `generator/events/` (one script per event). A script sets each second's price, volume, bid/ask split and price limits.
  - 6–12 events a day including history days, at least 10 min apart, between 09:40 and 15:50. Only today's are `drillable`. Every event plays out; there are no failed versions.
  - Facts cover the signature (`startSec` to `revealSec`). `?debug` shades the spans.
  - Event volume is balanced across the event's prices like the rest of the day's, and daily volume stays near the target. Changing any of this changes every market: bump `GENERATOR_VERSION` and the pinned hash in `tests/engine/session.test.ts`.

Requirement numbers below (R1–R27) are the ones in section 8 of the requirements doc.

---

## 1. Key decisions

| Decision | Choice | Why |
|---|---|---|
| Language | TypeScript everywhere | One language for the engine, the analytics and the UI. The engine also runs in a Web Worker. |
| Runtime | Browser only, no backend server | Everything is synthetic and there is one user, so no server is needed. Runs the same on Windows 11, Linux and WSL. |
| Build/dev | Vite + Node 22 LTS or later (Vitest 5 needs ≥ 22.12) | `npm install && npm start` opens `http://localhost:5173`. `start.cmd` and `start.sh` wrap it. |
| UI framework | React 18 + Zustand | For the chrome only: top bar, dialogs, panels. The chart itself is not React. |
| Chart rendering | Custom Canvas 2D renderer | No charting library draws a TTG-style footprint (bid×ask cells, gold box, tags, bubbles). A canvas we control is how we get "looks very much like the images" (R3). |
| Market generation | Generate the whole session up front, in a Web Worker | Keeps sessions repeatable (R14), makes replay simple (R21) and keeps the answer key hidden (R26). The trainee's actions can never change the market. |
| Randomness | Seeded PRNG (sfc32), split into named sub-streams | Session number = seed. Sub-streams (`price`, `flow`, `l3`, `events`, one per day) keep a change in one generator from shifting all the others. |
| Prices | Integer ticks inside the code. Dollars only for display | Avoids float bugs in price-level grouping, imbalance comparisons and S/R matching. |
| Symbol settings | One JSON file per symbol (`engine/symbols/spy.json`), validated at load with a zod schema | Matches the requirements' "settings file" wording and SpreadLab's JSON presets. It can be edited without touching code. |
| Persistence | IndexedDB (through `idb`), plus JSON export/import | Holds the account, trades, settings and session records. Export protects against browser-profile loss. |
| Tests | Vitest (unit, invariant, calibration). Playwright later for visual checks | — |

Options considered and rejected:
- **Python backend + JS front end.** Two runtimes to install on Windows, and a WebSocket hop for 1 Hz data. It gains nothing here.
- **Electron or Tauri.** Not needed for v1. Can wrap the static build later if a desktop icon is wanted.
- **lightweight-charts / ECharts.** Can't draw the footprint cells. We would have to fight them.

### Compared with SpreadLab

SpreadLab (`../spreadlab`, described in `../spreadlab/OVERVIEW.md`) is the user's other trading lab. This plan follows it where the problems match and departs from it on purpose in three places.

**Same approach**
- One engine at any resolution. SpreadLab's resolution changes only the sampling grid; here every timeframe regroups the same tape.
- Hand-drawn charts, no charting library: SVG there, Canvas here because a footprint draws thousands of numbers.
- A seeded synthetic market, weekdays 09:30–16:00, positions closed at the end of the day.
- Declarative JSON configuration: strategy presets there, symbol settings here (section 12).
- Mid vs worst-case pricing. Here: a one-tick synthetic quote, market orders fill at the far side.
- Issue-first build phases.

**Deliberate differences**

| | SpreadLab | Footprint Lab | Reason |
|---|---|---|---|
| Stack | Python FastAPI backend + Next.js frontend, two processes | TypeScript only, in the browser, one process | The lab is live at 1 Hz. A Python engine would need a server push connection and would either compute every footprint mark on the server or duplicate the rules in two languages. In the browser it's one process, and the footprint rules get unit tests. SpreadLab tests only its backend. |
| Saved data | JSON files on disk (`backend/data/strategies/`) | IndexedDB in the browser, plus JSON export/import | Follows from having no backend. Cost: data is tied to one browser profile and harder to inspect. Export/import covers backup. |
| Market generation | Pure function of `(seed, date, contract, second)`, computed on demand; each day independent | Whole session generated up front in a Web Worker; each day opens near the previous close | Support and resistance count hits across the 5 history days, so days must connect. Market events span minutes and shape the flow, so a single second can't be computed on its own. Up front costs about 6 MB and under 2 s. |

**Not copied**
- **Data-provider interface.** SpreadLab's engine sees only a `QuoteProvider` protocol so real data can be plugged in. The requirements rule out real data, so analytics read the `Tape` directly. If that ever changes, the seam goes between the engine output and the analytics: anything that can produce a `Tape`.

If matching SpreadLab's stack matters more than the points above, a FastAPI engine plus a WebSocket feed is workable. It means more moving parts, not a dead end. The decision recorded here is browser-only.

---

## 2. System overview

```
┌──────────────────────── Web Worker ────────────────────────┐
│  ENGINE (pure TS, no DOM)                                   │
│  SymbolConfig + seed ──► DayPlan (regimes + market events)  │
│                     ──► PricePath (per second, ticks)       │
│                     ──► OrderFlow (bid/ask vol per level)   │
│                     ──► L3 orders (inst / iceberg / cross)  │
│  Output: Tape (columnar typed arrays) + L3[] + EventLog     │
└───────────────┬────────────────────────────────────────────┘
                │ transfer (once, at session start)
┌───────────────▼──────────────── Main thread ───────────────┐
│ PLAYBACK  SessionClock ──► "revealed up to second T"        │
│              │                                              │
│ ANALYTICS    ├─► BarBuilder(tf, tickMult) ─► Bars + forming │
│  (pure,      ├─► Footprint marks (POC, imbalance, UA, EXH,  │
│  incremental)│     stacked zones), strip (Δ, Δ%, CVD, Max/Min) │
│              ├─► Indicators (EMA9, VWAP, ORH, S/R levels)   │
│              └─► Bubble aggregation (L3 → bubbles)          │
│ TRADING      FillEngine (reads revealed tape) ─► Account    │
│ TRAINING     DrillScheduler (reads EventLog) ─► pause/ask   │
│              Replay (EventLog + trade overlay)              │
│ STATE        Zustand stores ◄──► IndexedDB                  │
│ VIEW         React chrome  +  Canvas chart renderer         │
└─────────────────────────────────────────────────────────────┘
```

**The one rule:** every number on screen comes from the Tape. Footprint cells, volume bars, delta, CVD, VWAP and the L3 bubbles are all derived from it. L3 orders are a labeled subset of the tape: their shares are already in the per-level bid/ask volume, never added on top. So all views always agree (R25).

---

## 3. Repository layout

The layout as planned. Some names differ in the code; `OVERVIEW.md` lists the directories as they are.

```
footprint-laboratory/
  package.json  vite.config.ts  tsconfig.json  start.sh  start.cmd
  docs/reference/            # copy the figures from the .odt here
  src/
    engine/                  # NO DOM imports. Runs in the worker.
      rng.ts                 # sfc32, seed hashing, named sub-streams
      time.ts                # market-time helpers (RTH 09:30–16:00 ET)
      symbols/
        schema.ts            # zod schema → SymbolConfig type
        spy.json             # the only symbol for v1
        index.ts             # registry: imports *.json, validates, exports by symbol
      generator/
        dayPlan.ts           # regimes + event schedule for a day
        pricePath.ts         # per-second price process in ticks
        flow.ts              # per-second, per-level aggressive volume
        l3.ts                # institutional, iceberg, cross orders
        events/              # absorption.ts exhaustion.ts iceberg.ts breakout.ts
        session.ts           # history days + session day ⇒ SessionData
      tape.ts                # columnar Tape type + builders + index
      worker.ts              # message protocol: generate(seed, symbol) → SessionData
      version.ts             # GENERATOR_VERSION
    analytics/               # pure functions. No DOM, no stores.
      bars.ts                # aggregate the tape into bars for any tf / tickMult
      footprint.ts           # POC, imbalances, UA, EXH, stacked zones
      strip.ts               # vol, Δ, Δ%, CVD, Max, Min
      indicators/ ema.ts vwap.ts orh.ts levels.ts
      bubbles.ts             # L3 orders → bubbles, for each marker layout
    playback/
      clock.ts               # wall time ⇄ market time, pause, speed
      controller.ts          # ticks every second, catches up missed seconds
    trading/
      account.ts orders.ts fills.ts pnl.ts
    training/
      drills.ts explanations.ts records.ts history.ts
    persistence/
      db.ts exportImport.ts
    chart/                   # Canvas renderer. Not React.
      ChartEngine.ts         # owns the canvas, viewport and render loop
      viewport.ts scales.ts theme.ts format.ts hitTest.ts
      layers/                # grid, volumeBars, candles, cells, tags, overlays,
                             # zones, bubbles, axes, strip, crosshair, replayMarks
    state/                   # Zustand stores: session, settings, layers, account, drills
    ui/
      App.tsx
      ttg/                   # the TTG-style chrome
        TopBar.tsx InfoRow.tsx IndicatorTags.tsx BottomBar.tsx
        LayersPanel.tsx FootprintSettingsDialog.tsx BubbleDialog.tsx
      lab/                   # lab-only controls, kept visually separate
        SessionPanel.tsx TradeTicket.tsx Positions.tsx TradeList.tsx
        DrillModal.tsx ReplayPanel.tsx AccountSettings.tsx
  tests/
    engine/ analytics/ trading/ fixtures/
```

Dependency direction: `engine` ← `analytics` ← `playback/trading/training` ← `state` ← `chart/ui`. `engine` and `analytics` must never import from the layers above them. Lint-enforce this if possible.

---

## 4. Core data model

```ts
// Time: integer seconds since 09:30:00 ET on that day; 0..23399 for RTH.
// Day: dayIndex, negative for history days (-5..-1). 0 = the session day.
type Tick = number;            // integer price in ticks (SPY: $0.01)

// Loaded from engine/symbols/<sym>.json and validated by schema.ts (zod).
// The TS type is inferred from the schema: z.infer<typeof SymbolConfigSchema>.
// JSON has no comments, so the notes below go in the schema's .describe() text.
interface SymbolConfig {
  symbol: string;              // "SPY"
  name: string;                // "SPDR S&P 500 ETF Trust"
  tickSize: number;            // 0.01
  startPrice: number;          // ~738.50
  avgDailyVolume: number;      // tune so 3min bars ≈ 85K–400K (Figure 1)
  dailyVolatility: number;     // fraction, e.g. 0.008
  intradayVolumeCurve: number[]; // U shape, per 15 min
  printSize: { min: number; mode: number; max: number };
  institutional: { clipSizes: number[]; ordersPerCluster: [number, number] }; // 500/600 (Fig 3)
  iceberg: { clipSize: number; ordersRange: [number, number] };               // 2,000 (Fig 4)
  levelHitTolerance: Tick;     // 2 ($0.02), section 9 default
  reversalTicks: Tick;         // 20: move away that counts as a turn, for S/R hits (6.3)
  defaultTickMultiplier: number; // 2
}

// The tape. Columnar storage, sorted by (day, second). One row per (second, price level).
interface Tape {
  day: Int8Array; sec: Uint16Array; price: Int32Array;
  bidVol: Uint32Array; askVol: Uint32Array;   // shares by aggressive sellers / buyers
  secIndex: Map<number /*day*/, Uint32Array>; // offset of the first row of each second
  last: Map<number /*day*/, Int32Array>;      // last traded price of each second (candle open/close;
}                                             // rows within a second are ordered by price, not time)

interface L3Order {
  id: number; day: number; ms: number;        // ms since 09:30 (dialog shows hh:mm:ss)
  price: Tick; side: 'buy' | 'sell'; size: number;
  kind: 'institutional' | 'iceberg' | 'cross';
  groupId: number;                            // cluster / iceberg id → one bubble
  eventId?: number;
}

interface MarketEvent {                       // the hidden answer key (R26)
  id: number; day: number;
  type: 'absorption' | 'exhaustion' | 'iceberg_defense' | 'breakout';
  startSec: number; endSec: number; revealSec: number; // revealSec = when a drill may pause
  price: Tick; direction: 'up' | 'down';
  facts: Record<string, number>;              // e.g. { sellVolume: 45000, delta: -30000 }
  drillable: boolean;
}

interface SessionData {
  seed: number; symbol: string; generatorVersion: string;
  days: { dayIndex: number; date: string; open: Tick; close: Tick }[];
  tape: Tape; l3: L3Order[]; events: MarketEvent[];
}
```

Size estimate: about 3 levels per second × 23,400 s × 6 days ≈ 420K rows × 15 bytes ≈ 6 MB. L3 is a few thousand records. All of it fits in memory, so there is no streaming or paging.

---

## 5. Engine: synthetic market generation

### 5.1 Pipeline for each day

1. **DayPlan.** Opening gap from the previous close, then a sequence of regimes (trend up or down, range, reversal) with target prices and durations. Market events are scheduled on top: about 6–12 per day. Each gets a type, time window, price and direction, and becomes a `MarketEvent` in the log.
2. **PricePath.** One price per second, in ticks. A mean-reverting random walk pulled toward the regime target, with volatility scaled by the intraday curve. Events override the path while they are active:
   - **Absorption:** price pinned at a level while heavy one-sided aggression hits it.
   - **Exhaustion:** a push to a new extreme on fading volume, then a turn.
   - **Iceberg defense:** price repeatedly tests one level and it holds.
   - **Breakout:** a range, then a fast move out of it.
   
   Each second also records the range of levels it traded through (the path between consecutive prices).
3. **OrderFlow.** For each second: total volume = daily volume × intraday curve × noise (some seconds are much busier, as the doc notes). That volume is spread over the levels traded that second and split into bid/ask by aggressor bias. The bias follows the second's move, the recent trend and a slowly changing buying or selling pressure (#17). Volume is weighted by `1 / visits` to a price within ±20 s and raised at local highs and lows, wicks stay inside that range, and some turns trade on one side only (#23). Events (chunk 16) override it: absorption gives heavy aggression with no progress, breakout gives strong delta in the breakout direction, and exhaustion makes volume taper sharply at the extreme so EXH tags appear naturally.
4. **L3.** Large orders are carved out of the flow already generated, so their shares are already counted:
   - **Institutional:** clusters of 500/600-share orders at one price within seconds (Figure 3), more of them during events.
   - **Iceberg:** created by `iceberg_defense` events. 2,000-share clips refill at one price within seconds, and a group can mix sides (Figure 4).
   - **Cross:** a print classified as both sides. Half the shares go to bid and half to ask, so volume rises and delta doesn't move (section 3, proposed). Crosses are scattered with no link to the outcome, because a cross must never be a signal.
   
   Where carved-out volume is short at a level-second, the flow step tops it up. That keeps the invariant.
5. **Session assembly.** Days -5…-1 (history, section 9 default) and day 0 run through the same pipeline, with each day's open following the previous close. Dates are real weekdays counting back from the play date. Dates are labels only and never feed the seed.

**Repeatability (R14):** `SessionData = f(seed, symbolConfig, GENERATOR_VERSION)` and nothing else. Session records store the generator version. Replaying a session made by an older version shows a warning, because the data would differ.

**Performance target:** all 6 days in under 2 s in the worker, with a loading screen while it runs.

### 5.2 Calibration targets (from Figure 1, SPY 3min)

These become automated tests on generated data (tolerant ranges over many seeds). Already tested for 3min ×2 (`tests/engine/flow.test.ts`): median |Δ%| 8–20%, Δ agrees with the candle direction 60–85% of the time, 3× imbalance on 5–20% of rows, EXH on 8–20% and UA on 70–95% of highs and lows.

Only `+ - * /` and `Math.sqrt` may be used on numbers that reach the tape, so every browser builds the same market.
- 3min volume mostly 85K–400K. 3min range mostly $0.10–$0.45. At tick multiplier 2, about 8–25 rows per candle.
- |Δ%| mostly under 50%, sometimes ±10–50%. POC volume about 10–25% of candle volume.
- UA on many candle extremes, EXH occasionally (the "a few more than TTG.AI" rule).
- A few L3 bubbles per hour normally, clustered during events.

---

## 6. Analytics: derived views

All pure functions over `(tape, revealedUpTo, settings)`. Closed bars are cached per `(timeframe, tickMult)` and never recomputed. Only the forming bar is updated each second. Setting changes that affect only marks (ratio, min vol, toggles) recompute the marks on cached level data. Changing the tick multiplier regroups rows, which is still cheap.

### 6.1 Bars (R1, R2, R25)
- The base aggregation is 1 tick per level per second. A bar for timeframe `tf ∈ {1,3,5}` minutes and multiplier `m` groups seconds `[k·60·tf, (k+1)·60·tf)` and rows `floor(price/m)`.
- Switching timeframe re-groups the same tape. It never touches the market (proposed in section 6).
- **Auto multiplier:** pick the smallest of {1,2,4,5,10,20} whose row height is at least ~13 px at the current price scale. To avoid flicker it only changes when rows fall below 12 px or finer rows would reach 15 px (`autoTickMult`).

### 6.2 Footprint marks (section 2 rules)
| Mark | Definition used in code |
|---|---|
| Delta | Σask − Σbid |
| Delta % | Delta / Vol |
| CVD | Running Σ delta from the RTH session start (history days don't carry over, matching the Settings text "Session cumulative") |
| Max / Min | Largest / smallest per-row delta (ask−bid) in the bar (R16, single-level rule) |
| POC (gold box) | The row with the highest bid+ask. Ties go to the row nearest the close |
| Buy imbalance (green ask) | `ask[r] ≥ ratio × bid[r−1]` and `ask[r] ≥ minImbalanceVol`. If `bid[r−1] = 0`, it counts when `ask[r] > 0` and passes min vol |
| Sell imbalance (red bid) | `bid[r] ≥ ratio × ask[r+1]`, same zero and min-vol handling |
| Big cluster | Row vol ≥ `bigClusterVol` (0 = off) |
| Stacked zone | ≥ `minStackedLevels` adjacent rows with the same-side imbalance in one bar. The zone spans those rows and extends right until a later trade crosses the far edge (buy zone: trade below zone low; sell zone: trade above zone high) |
| UA | At the high row (and separately the low row): bid > 0 and ask > 0. None on a one-row bar (Figure 7 at 0:01) |
| EXH | At the high row: rowVol(high) < 25% × rowVol(high−1). Same at the low |

Check against Figure 1: the 14:15 high has 336 + 939 = 1,275, which is about 6% of 4.5K + 16.5K. So it is EXH ✔.

Decided in chunk 06: the top and bottom rows are compared only where a diagonal neighbour exists, and stacked zones stay open across days until traded through.

On a forming bar these marks are recomputed every second, so the gold box moves and imbalances and tags appear and disappear as the candle builds (R11, Figure 7).

### 6.3 Indicators (R9, R13)
- **EMA(9):** on the closes of the selected timeframe. The forming bar uses its current close, so the line's last point moves live.
- **VWAP:** Σ(price × vol)/Σvol over day 0 RTH, exact from the tape.
- **ORH / ORL:** max high and min low from 09:30:00 up to the ORB end time (default 09:45, set in the lab's Settings). Shown as forming until then.
- **Support / resistance zones (#62):** from closed 3-minute candles over all history days plus the revealed session, whatever timeframe is shown.
  1. A candle with a wick of at least `wickMinTicks` is a touch at that wick's end.
  2. The **touch line** is where the most wicks end (within `levelHitTolerance`). The zone runs from it to the median body edge of those candles, its width held between `zoneMinTicks` and `zoneMaxTicks`.
  3. A zone needs `minor.hits` touches. Overlapping zones merge into the strongest.
  4. Show the 3 nearest on each side of the last price, as a shaded band with the touch line drawn and labeled. SUP or RES flips as price crosses.
- **Zone reactions:** on reaching a zone, price holds (turning somewhere inside it), false-breaks (3–10 ticks past the far edge, then back) or breaks out, by the percentages in `levelReactions`. `major.hits` or more is major.

### 6.4 Bubbles (section 3, R7, R17, R22–R24)
- Bubbles are grouped by `(bar, groupId)`, or by `(bar, price, kind, side)` when there's no group. The label is the order count (`▼ 16`, `▲ 9`, `◆ ×51`, or a gray crossing marker).
- **Marker layouts:** *At Price* places the bubble at its price beside the bar. *Stacked* stacks them in a column beside the bar. *1 Per Bar* merges into one bubble per bar per kind.
- **Click → BubbleDialog:** title by kind ("Inst Sell Whale", "Iceberg Absorption", "Crossing"), header `@ price · ×count (total)`, and the latest 6 rows (time, size, order type).

---

## 7. Playback and time (R10, R12)

- **SessionClock:** `marketSec = baseSec + (now − wallStart − pausedMs) × speed / 1000`, with `speed ∈ {0.5, 1, 2, 5, 10, 30}`. A speed change moves the reference point, so market time doesn't jump. The controller wakes at most about 10 times a second, so high speeds deliver several seconds per redraw. A page reload goes back to 1×.
- **PlaybackController:** a 1 Hz loop (plus a re-sync on `visibilitychange`). Each tick:
  1. Compute `T = floor(marketSec)`.
  2. For each second in `(lastT, T]`, in order: push it into the bar builders and run the FillEngine on it.
  3. Check the drill scheduler and pause if needed.
  4. Ask the chart to redraw.
  
  Processing missed seconds in order matters, because browsers throttle background tabs. On refocus we catch up exactly, and limit and stop orders trigger in the right order.
- **Session start:** the history days are already on the chart, and you can scroll back through them (R27). Day 0 starts at 09:30:00 with the first forming candle showing one row. No start-time picker (decided in chunk 11).
- **End:** at 16:00 or when you press Stop. The session record is saved.
- **Countdown tag** on the price axis: `tf·60 − (T mod tf·60)`, as mm:ss.
- The clock shows market time, e.g. `14:29:13 UTC-5`. A fixed ET offset is fine for synthetic data.
- The badge reads READY before Start, LIVE while playing, PAUSED when paused, ENDED after Stop or 16:00, and REPLAY in replay.

---

## 8. Chart renderer

- One `<canvas>` for the plot, the price axis and the strip, sized for devicePixelRatio. `ChartEngine` owns the viewport (bar width, right-edge bar index, price range, auto/log/% modes) and draws its layers in order:
  `grid → volumeBars (behind candles) → watermark → candle bodies/wicks → cells → tags(UA/EXH) → zones → overlays (EMA, VWAP, SUP/RES/ORH/ORL lines + labels) → bubbles → replay marks → crosshair → price axis (last-price tag + countdown) → strip → time axis`.
- Redraw on data ticks (1 Hz) and on interaction (pointer, wheel, buttons) through rAF. There is no continuous 60 fps loop. Draw only the visible bars.
- **Cell display modes:** *Bid×Ask* draws two numbers with shaded bars proportional to row max (as in Figure 7). *Delta* draws one signed number. *Volume* draws a histogram bar plus the total. *Profile* draws bid/ask bars around a center line, without numbers.
- **Number format:** `336`, `4.5K`, `130.0K`, `1.1M`, `-` for 0, signed in the strip (`+147.4K`).
- **Built so far:** drag the price axis to stretch prices (auto-fit off, plot then drags vertically; double-click restores). Drag the time axis to scale time around the middle (double-click restores the width). The starting view is about 15 candles (96 px per bar). Plain candles replace cells below 76 px per bar or 9 px per row.
- **Theme:** colors sampled from Figure 1 and kept in `theme.ts` (background, teal up, red down, gold POC, yellow UA, purple EXH, cyan ORH dashed line, teal SUP dashed line, green EMA, pink VWAP).
- **Interaction:** wheel zoom, drag pan, the zoom/scroll/reset buttons, and the **Live** button, which snaps back to the right edge and turns on auto-follow. Hovering a candle updates the info row (OHLC/Vol). Clicking a bubble does a hit test and opens its dialog.

---

## 9. UI: TTG replica vs lab controls

The TTG area copies the screenshots. Lab controls sit in a collapsible right-hand panel styled to match but clearly separate, so the replica stays faithful.

| Element | v1 state |
|---|---|
| Symbol box (SPY), last price, timeframe dropdown (1m/3m/5m), LIVE badge | **Works** |
| Compare, chart type (only Footprint works), More, date ranges (5y…1d), calendar, %/log, A/L/% | Shown only (R4) |
| Info row (OHLC, Vol) | Works |
| Indicator tags: EMA(9) and VWAP with show/hide, settings, remove | Works (EMA settings: period) |
| Chart Patterns tag | Shown only (static text) |
| Layers panel: NL3 Order Flow, Marker Layout, Candle Vol/Delta Strip, Pro Footprint Settings | **Works** |
| Layers panel: Volume Profile, Magnifier Lens, Options Flow, Extended Hours, Option Contract Overlay, Contract Alerts, Chart Locks | Shown only (toggles move but do nothing; tooltip "Not in this version") |
| Footprint Settings dialog: every control in Figure 6, Reset to Defaults = Figure 6 values | **Works** (R8). The slider and number box stay in sync, from 1.5 to 5.0 in steps of 0.1 |
| RTH badge, clock | Works (display) |
| **Lab panel:** session number (new/enter), Start/Pause/Resume/Stop, speed select, drills on/off | Works |
| **Lab panel:** trade ticket, position, open/closed P&L, trade list, account balance/reset | Works |

Settings and layer state persist in IndexedDB.

---

## 10. Trading (R18, R19)

The user's rule (#69): an underlying above $50 is traded through its options, otherwise its shares. SPY is options only; share trading waits for a symbol under $50.

- **Account:** one account. Starting balance defaults to $25,000 and can be changed. Reset returns cash to the starting balance and clears history (after confirming). Commission is $0 per contract by default (configurable).
- **Options:** 0DTE, $1 strikes, 10 each side. Priced by Black-Scholes from the last price and the time left; implied volatility comes from the symbol's daily volatility. Spread at least $0.01, wider as premium rises.
- **Orders:** buy calls and puts, or open a debit or credit vertical at one net price; market or limit, day only. Stop and target on the underlying's price or the option's; one cancels the other.
- **Fills:** market orders fill the next second at the ask or bid; limits when the quote reaches them; a triggered stop or target closes at market. The trainee's orders never change the tape.
- **Buying power:** cash. A long option costs its premium, a debit spread its debit, a credit spread reserves its width less the credit. No uncovered selling.
- **P&L:** average price per position; open P&L at the bid; the trade list shows entry, exit, contracts, P&L and times.
- **End:** at 16:00 positions settle at intrinsic value. Stop, or loading another session, closes them at the current quote.

---

## 11. Training (R20, R21, R26)

- **Drill scheduler:** when drills are on, for each `drillable` event whose `revealSec` is reached, pause the clock. At least 10 market minutes between drills and at most 8 per session (#75). **Drill now** asks about another session at any time.
- **Question (v1):** "What is happening near $X?" Choices are Absorption, Exhaustion, Iceberg defense, Breakout, Nothing notable. "Nothing notable" drills are added at random times with no event, so you can't learn that every pause means something.
- **After you answer:** show right or wrong and an explanation filled in from the event's `facts` (e.g., "Sellers hit 738.40 with 45.2K shares over 90 s, delta −31K, but price didn't drop a tick"). The relevant candles are highlighted. Then Resume.
- **Crosses:** explanation templates must never cite a cross as the reason. A unit test checks the templates.
- **Replay:** pick a finished session from history. Its seed regenerates exactly the same market. Overlays: event spans (shaded time×price boxes with type labels) and your trades (entry/exit arrows plus a P&L tag), and the drill answers appear as markers.
- **Records:** `SessionRecord { id, seed, symbol, date, generatorVersion, endSec, trades[], answers[] }` in IndexedDB, the latest 100 (`training/history.ts`).

---

## 12. Symbols (R15)

Everything specific to a symbol lives in `engine/symbols/<sym>.json`, checked against the `SymbolConfig` schema in `schema.ts` when it loads. A bad or missing field fails at startup with a clear message, and a unit test validates every JSON file. No other module may branch on the symbol name.

Example `spy.json` (values are first guesses; calibration tunes them):

```json
{
  "symbol": "SPY",
  "name": "SPDR S&P 500 ETF Trust",
  "tickSize": 0.01,
  "startPrice": 738.5,
  "avgDailyVolume": 45000000,
  "dailyVolatility": 0.008,
  "intradayVolumeCurve": [2.2, 1.6, 1.3, 1.1, 1.0, 0.9, 0.8, 0.75, 0.7, 0.7, 0.7, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1.0, 1.1, 1.2, 1.3, 1.4, 1.6, 1.8, 2.3, 2.8],
  "printSize": { "min": 1, "mode": 100, "max": 5000 },
  "institutional": { "clipSizes": [500, 600], "ordersPerCluster": [4, 20] },
  "iceberg": { "clipSize": 2000, "ordersRange": [15, 60] },
  "levelHitTolerance": 2,
  "reversalTicks": 20,
  "defaultTickMultiplier": 2
}
```

Adding TSLA means writing `tsla.json` (the registry picks it up) and tuning the calibration tests' expected ranges for it. The symbol box becomes a working selector once a second symbol exists.

---

## 13. Testing strategy

- **Determinism:** the same seed gives a byte-identical tape hash. Different seeds give different hashes.
- **Invariants:** Σ row volume = bar volume. A 3min bar = merge of its three 1min bars (OHLC, rows, delta). L3 shares ≤ per-level tape volume. A cross leaves delta unchanged. CVD equals Σ delta.
- **Rule fixtures:** hand-built bars that check each rule in 6.2, including the Figure 1 examples (14:15 EXH, 14:21 imbalance 16.4K vs 4.1K, Max − Min arithmetic).
- **Calibration:** run 50 seeds and check the 5.2 ranges.
- **Trading:** fill rules, short P&L, catch-up after a 10-minute gap (stops trigger in order).
- **Screenshot:** one Playwright picture of session 1 at 14:29:14 (`e2e/`), with its baseline made on Linux.

---

## 14. Build phases

**The detailed plan is `IMPLEMENTATION_PLAN.md`:** 23 chunks, each with its dependencies, scope, "Done when" list and review checkpoints. The phases below are the summary.

Each phase gets its own GitHub issue(s), and each ends with something runnable.

1. **Scaffold.** Vite/React/TS, lint rules for layering, Vitest, start scripts, `docs/reference` figures.
2. **Engine v0.** RNG, SPY config, random-walk price path, flow, tape, worker, determinism test.
3. **Static footprint.** Bar builder, Bid×Ask cells, POC, axes, volume bars, strip. Should look like Figure 1 for a fixed time.
4. **Live playback.** Clock, forming candle, countdown, timeframe switch, zoom/scroll/Live, catch-up.
5. **Footprint mechanics + Settings dialog.** Imbalances, UA, EXH, stacked zones, all 4 display modes, tick multiplier including Auto, Reset.
6. **Indicators.** History days, EMA, VWAP, ORH, S/R.
7. **Market events + L3.** DayPlan events, institutional/iceberg/cross orders, bubbles, dialogs, Layers panel, marker layouts, calibration tests.
8. **Trading.** Account, ticket, fills, P&L, trade list, persistence, export/import.
9. **Training.** Drills, explanations, session history, replay overlays.
10. **Polish.** The remaining shown-only chrome, theme fidelity pass, checks on Windows 11 and Linux.

---

## 15. Open questions

Section 9 of the requirements was left blank, so its defaults are adopted: $0.02 hit tolerance, 5 history days, 3 nearest levels above and below, shorting allowed.

New questions from this plan. The proposed default is used if left unanswered:

| # | Question | Proposed default |
|---|---|---|
| 1 | Allow jumping to the next event or trade in replay? | **Decided (#77): yes**, Next mark, in replay only. Live sessions have speeds 0.5× to 30× (#30) |
| 2 | Pause automatically when the tab is hidden or the PC sleeps? | **Decided (chunk 10): no.** The clock catches up |
| 3 | Buying power | **Decided (#69): cash**, no margin |
| 4 | Commissions | **Decided (chunk 19):** $0, configurable |
| 5 | Limit-order fill rule | **Decided (chunk 19):** when the quote reaches the limit |
| 6 | Drill frequency | **Decided (#75):** at most 8 per session, at least 10 market minutes apart, about 1 in 4 a decoy |
| 7 | Start a session later than 09:30? | **Decided (chunk 11): no picker.** Always 09:30 |
| 8 | Swing reversal size for S/R hits | **Decided (chunk 15): 20 ticks** (SPY); 10 gave far too many levels |
