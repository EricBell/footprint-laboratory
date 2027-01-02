/** Lab controls, kept apart from the TTG-style replica (HANDOFF §9). */
import { useState, type FormEvent } from 'react';
import { GENERATOR_VERSION, MAX_SEED, isValidSeed } from '../../engine';
import { version as APP_VERSION } from '../../../package.json';
import { useDrillStore, useHistoryStore, usePlaybackStore, useSessionStore } from '../../state';
import { DrillControls } from './DrillControls';
import { HistoryList } from './HistoryList';
import { ReplayPanel } from './ReplayPanel';
import { SettingsDialog } from './SettingsDialog';
import { SpeedSelect } from './SpeedSelect';
import { TradeSummary } from './TradeSummary';

/** "New" picks from a range that is easy to write down. */
const randomSeed = () => 1 + Math.floor(Math.random() * 999_999);

export function SessionPanel() {
  const { status, seed, error, load } = useSessionStore();
  const { state, speed, setSpeed, start, pause, resume, stop } = usePlaybackStore();
  // The session waits while a drill is on screen.
  const drilling = useDrillStore((s) => s.current !== null || s.loading);
  const replay = useHistoryStore((s) => s.replay);
  const [open, setOpen] = useState(true);
  const [settings, setSettings] = useState(false);
  const [input, setInput] = useState(String(seed));
  const [inputError, setInputError] = useState<string | null>(null);

  // The box follows the loaded number, e.g. after "New".
  const [shownSeed, setShownSeed] = useState(seed);
  if (seed !== shownSeed) {
    setShownSeed(seed);
    setInput(String(seed));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const value = /^\d+$/.test(input.trim()) ? Number(input) : NaN;
    if (!isValidSeed(value)) {
      setInputError(`Enter a whole number from 0 to ${MAX_SEED}.`);
      return;
    }
    setInputError(null);
    void load(value);
  }

  const loading = status === 'loading';
  const active = state === 'running' || state === 'paused';

  if (!open) {
    return (
      <aside className="lab collapsed">
        <button type="button" aria-label="Show session panel" onClick={() => setOpen(true)}>
          ‹
        </button>
      </aside>
    );
  }

  return (
    <>
      <aside className="lab">
        <div className="lab-header">
          <h1>Lab · Session</h1>
          <button type="button" aria-label="Hide session panel" onClick={() => setOpen(false)}>
            ›
          </button>
        </div>
        {replay ? (
          <ReplayPanel replay={replay} />
        ) : (
          <>
            <form onSubmit={submit}>
              <label>
                Session number
                <input
                  inputMode="numeric"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                />
              </label>
            </form>
            <div className="lab-row">
              <button type="button" onClick={(e) => submit(e)} disabled={loading}>
                Load
              </button>
              <button
                type="button"
                onClick={() => {
                  setInputError(null);
                  void load(randomSeed());
                }}
                disabled={loading}
              >
                New
              </button>
            </div>
            <div className="lab-row">
              {state === 'running' && (
                <button type="button" onClick={pause}>
                  Pause
                </button>
              )}
              {state === 'paused' && (
                <button type="button" onClick={resume} disabled={drilling}>
                  Resume
                </button>
              )}
              {!active && (
                <button type="button" onClick={start} disabled={status !== 'ready' || drilling}>
                  Start
                </button>
              )}
              <button type="button" onClick={stop} disabled={!active}>
                Stop
              </button>
            </div>
            <SpeedSelect speed={speed} onChange={setSpeed} />
            {(inputError ?? error) && <p className="error">{inputError ?? error}</p>}
            <DrillControls />
            <TradeSummary />
            <HistoryList />
          </>
        )}
        <div className="lab-footer">
          <div className="lab-row">
            <button type="button" onClick={() => setSettings((shown) => !shown)}>
              Settings
            </button>
          </div>
          <div className="versions">
            <span title="App version">app {APP_VERSION}</span>
            <span title="Market generator version">gen {GENERATOR_VERSION}</span>
          </div>
        </div>
      </aside>
      {settings && <SettingsDialog onClose={() => setSettings(false)} />}
    </>
  );
}
