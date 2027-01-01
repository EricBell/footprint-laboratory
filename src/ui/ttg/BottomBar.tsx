import { ET_UTC_OFFSET_LABEL, GENERATOR_VERSION, secToClock } from '../../engine';
import type { ChartEngine } from '../../chart';
import { Icon, Stub } from './Controls';

const RANGES = ['5y', '1y', '6m', '3m', '1m', '5d', '1d'];

export function BottomBar({
  sec,
  chart,
  autoFit,
}: {
  sec: number;
  chart: () => ChartEngine | null;
  autoFit: boolean;
}) {
  return (
    <footer className="ttg-bar ttg-bottom">
      {RANGES.map((range) => (
        <Stub key={range}>{range}</Stub>
      ))}
      <span className="divider" />
      <Stub label="Calendar">
        <Icon name="calendar" />
      </Stub>
      <span className="spacer" />
      <span className="version" title="Market generator version">
        ver {GENERATOR_VERSION}
      </span>
      <span className="clock">
        {secToClock(sec)} {ET_UTC_OFFSET_LABEL}
      </span>
      <Stub className="ttg-button rth">RTH</Stub>
      <span className="divider" />
      <Stub>%</Stub>
      <Stub>log</Stub>
      <button
        type="button"
        className="ttg-button"
        aria-pressed={autoFit}
        onClick={() => chart()?.setAutoFit(!autoFit)}
      >
        auto
      </button>
    </footer>
  );
}
