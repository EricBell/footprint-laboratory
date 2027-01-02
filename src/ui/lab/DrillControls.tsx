/** In the sidebar: drills on or off, one on demand, and the scores. */
import { useDrillStore, useSessionStore } from '../../state';
import { score } from '../../training';

export function DrillControls() {
  const seed = useSessionStore((s) => s.seed);
  const ready = useSessionStore((s) => s.status === 'ready');
  const { enabled, setEnabled, practice, records, current, loading, error } = useDrillStore();
  const scheduled = records.filter((r) => r.mode === 'scheduled');
  const scores = [
    ['This session', score(scheduled.filter((r) => r.seed === seed))],
    ['All sessions', score(scheduled)],
    ['Practice', score(records.filter((r) => r.mode === 'practice'))],
  ] as const;
  return (
    <div className="drill-controls">
      <label>
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        Pause for drills
      </label>
      <div className="lab-row">
        <button
          type="button"
          disabled={!ready || loading || current !== null}
          onClick={() => void practice()}
        >
          {loading ? 'Loading…' : 'Drill now'}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {scores.map(([name, { right, asked }]) =>
        asked > 0 ? (
          <div key={name}>
            {name}: {right}/{asked}
          </div>
        ) : null,
      )}
    </div>
  );
}
