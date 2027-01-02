# footprint-laboratory
Web app to train a user on footprint chart usage and strategies.

## Run

Requires Node.js 22 or later.

- Linux / WSL: `./start.sh`
- Windows: `start.cmd`
- Or: `npm install && npm start`, then open http://localhost:5173

The first run installs the dependencies, so it takes a minute or two. Use a recent Chrome, Edge or Firefox.

## Use

1. Pick a session number (or **New**) and a speed, then **Start**.
2. **Trade** opens the option chain and your account.
3. **Pause for drills** asks about market events as they happen; **Drill now** practises on other sessions.
4. **Stop** saves the session under **History**, where it can be replayed.

Saved data stays in the browser. **Trade → Account → Export backup** keeps a copy.

## Develop

`npm run lint`, `npm run typecheck`, `npm test`.

`npm run test:screen` compares the chart with a saved screenshot (Linux; first run `npx playwright install chromium`).

See `OVERVIEW.md` for a summary, `HANDOFF.md` for the architecture and `IMPLEMENTATION_PLAN.md` for the build plan.
