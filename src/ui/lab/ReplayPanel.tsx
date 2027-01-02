/** In place of the session controls while a past session plays again. */
import { formatMoney } from '../../chart';
import { GENERATOR_VERSION, secToClock } from '../../engine';
import { useHistoryStore, useReplayStore, type Replay } from '../../state';
import { SpeedSelect } from './SpeedSelect';
import { tone } from './TradeSummary';

export function ReplayPanel({ replay }: { replay: Replay }) {
  const { record } = replay;
  const { close, nextMark } = useHistoryStore();
  const { state, sec, speed, setSpeed, start, pause, resume, stop } = useReplayStore();
  const active = state === 'running' || state === 'paused';
  const pnl = record.trades.reduce((sum, t) => sum + t.pnl, 0);

  return (
    <>
      <div>
        Replay of session {record.seed}, played {record.date} to {secToClock(record.endSec)}
      </div>
      <div>
        {record.trades.length} trades, <span className={tone(pnl)}>{formatMoney(pnl, true)}</span>
      </div>
      {record.generatorVersion !== GENERATOR_VERSION && (
        <p className="error">
          Recorded with generator {record.generatorVersion}; this market may differ.
        </p>
      )}
      <div className="lab-row">
        {state === 'running' && (
          <button type="button" onClick={pause}>
            Pause
          </button>
        )}
        {state === 'paused' && (
          <button type="button" onClick={resume}>
            Resume
          </button>
        )}
        {!active && (
          <button type="button" onClick={start}>
            Start
          </button>
        )}
        <button type="button" onClick={stop} disabled={!active}>
          Stop
        </button>
      </div>
      <div className="lab-row">
        <button type="button" onClick={nextMark} disabled={sec >= record.endSec}>
          Next mark
        </button>
        <button type="button" onClick={close}>
          Done
        </button>
      </div>
      <SpeedSelect speed={speed} onChange={setSpeed} />
    </>
  );
}
