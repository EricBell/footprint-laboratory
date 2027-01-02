/** Settings of the lab itself. Add further ones as rows below the first. */
import { useEffect, useState } from 'react';
import { clockToSec, secToClock } from '../../engine';
import { ORB_END, useSettingsStore } from '../../state';
import { Icon } from '../ttg/Controls';

/** Session second → 'hh:mm', as a time box holds it. */
const toClock = (sec: number) => secToClock(sec).slice(0, 5);

/** A time box that applies each time in range as it is typed. */
function OrbEndField() {
  const end = useSettingsStore((s) => s.lab.orbEndSec);
  const setLab = useSettingsStore((s) => s.setLab);
  /** What is typed but out of range; null while the box shows the setting. */
  const [draft, setDraft] = useState<string | null>(null);

  /** Moves a time out of range to the nearest limit. */
  function settle() {
    if (draft) setLab({ orbEndSec: clockToSec(draft) });
    setDraft(null);
  }

  return (
    <input
      type="time"
      aria-label="ORB end time"
      value={draft ?? toClock(end)}
      min={toClock(ORB_END.min)}
      max={toClock(ORB_END.max)}
      onChange={(e) => {
        const text = e.target.value;
        const sec = text ? clockToSec(text) : NaN;
        const inRange = sec >= ORB_END.min && sec <= ORB_END.max;
        if (inRange) setLab({ orbEndSec: sec });
        setDraft(inRange ? null : text);
      }}
      onBlur={settle}
      onKeyDown={(e) => e.key === 'Enter' && settle()}
    />
  );
}

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <section className="popup lab-settings" role="dialog" aria-label="Settings">
      <header>
        <h2>Settings</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <div className="box">
        <div className="field-row">
          <b>ORB end time</b>
          <OrbEndField />
        </div>
        <small>The opening range starts at 09:30 and ends at this time.</small>
      </div>
    </section>
  );
}
