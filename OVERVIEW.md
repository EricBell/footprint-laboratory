# Footprint Lab — Overview

> A browser app for practising footprint-chart reading and 0DTE options trading on a synthetic market that develops in real time.

## Status

| Phase | Scope | State |
|-------|-------|-------|
| A–C | Scaffold, engine, analytics, static footprint chart | Done |
| D–E | Live playback, settings, indicators, support and resistance | Done |
| F | Market events, Level 3 orders, bubbles and order dialogs | Done |
| G | Options trading, account, saving and backup | Done |
| H | Pause-and-ask drills, session history and replay | Done |
| I | Visual fidelity and platform checks | Done (#79) |

The build plan is `IMPLEMENTATION_PLAN.md`; the architecture and decisions are in `HANDOFF.md`.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Language | TypeScript |
| UI | React 18, Zustand |
| Chart | Hand-drawn Canvas 2D |
| Build | Vite, Node 22 or later |
| Data | Synthetic, generated in a Web Worker; saved in IndexedDB |
| Tests | Vitest; one Playwright screenshot test |

There is no server.

## Directory Structure

```
src/
  engine/       seeded market generator, events, Level 3 orders, symbol settings
  analytics/    bars, footprint marks, strip, indicators, bubbles
  playback/     session clock and controller
  trading/      option pricing, broker, account
  training/     drill planning, explanations, session records
  persistence/  IndexedDB key-value store
  state/        Zustand stores tying the above together
  chart/        canvas renderer
  ui/           TTG-style chrome (ttg/) and lab controls (lab/)
tests/          unit and invariant tests, by layer
e2e/            screenshot test and its baseline
docs/reference/ figures the screen is modelled on
```

## Architecture

- A session number is the seed. The worker generates five history days and today as one tape of volume per second and price; the same number and generator version give the same market.
- Playback reveals the tape one second at a time. Subscribers run in the stages bars, fills, drills, view.
- Every number on screen is derived from the tape, so the views agree.
- Your trading never changes the market.
- Layers depend one way: engine ← analytics ← playback, trading, training, persistence ← state ← chart ← ui. Lint enforces it.

## Running

`./start.sh` (Linux, WSL) or `start.cmd` (Windows), then http://localhost:5173. See `README.md` for development commands.

## Known limitations

- On a small window (about 1280×800) 5-minute candles show no cell numbers at the default view. The Auto row size (Footprint Settings) is the way round it.
- Saved data is tied to one browser profile; use Export backup.
- A page reload during a session leaves no history record.
- A stop or target that can never trigger is accepted without warning (#73).
- Generated volume is not yet calibrated against real charts (#31), nor icebergs against real samples (#66).

## Left out

- Real market data.
- Share trading (SPY is traded through options only).
- The crosshair with price and date tags shown in the figures.
- Controls that are shown only, each marked "Not in this version".

## Notes & Gotchas

- Changing anything that changes the market means bumping `GENERATOR_VERSION` and the pinned hash in `tests/engine/session.test.ts`.
- Only `+ - * /` and `Math.sqrt` may be used on numbers that reach the tape.
- The screenshot baseline is made on Linux. After an intended visual change run `npm run test:screen -- --update-snapshots` and look at the picture before committing it.
- The 2-second generation budget is checked only in CI on Linux.
