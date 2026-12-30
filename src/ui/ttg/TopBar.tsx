import { TIMEFRAMES, type Timeframe } from '../../analytics';
import type { PlaybackState } from '../../playback';
import { Icon, Stub } from './Controls';

const BADGE: Record<PlaybackState, string> = {
  idle: 'READY',
  running: 'LIVE',
  paused: 'PAUSED',
  ended: 'ENDED',
};

export function TopBar({
  symbol,
  price,
  rising,
  timeframe,
  onTimeframe,
  playback,
}: {
  symbol: string;
  price: string;
  /** Against the previous day's close. */
  rising: boolean;
  timeframe: Timeframe;
  onTimeframe: (timeframe: Timeframe) => void;
  playback: PlaybackState;
}) {
  return (
    <header className="ttg-bar ttg-top">
      <Stub className="ttg-button outlined">
        <b>{symbol}</b>
        <Icon name="search" />
      </Stub>
      <Stub className="ttg-button outlined">
        <Icon name="compare" />
        Compare
      </Stub>
      <span className={`last-price ${rising ? 'up' : 'down'}`}>{price}</span>
      <label className="ttg-button outlined">
        <Icon name="clock" />
        <select
          aria-label="Timeframe"
          value={timeframe}
          onChange={(e) => onTimeframe(Number(e.target.value) as Timeframe)}
        >
          {TIMEFRAMES.map((tf) => (
            <option key={tf} value={tf}>
              {tf}m
            </option>
          ))}
        </select>
      </label>
      <Stub className="ttg-button outlined">
        <Icon name="layers" />
        Footprint
      </Stub>
      <span className={`live-badge ${playback}`}>● {BADGE[playback]}</span>
      <span className="spacer" />
      <Stub className="ttg-button outlined">
        <Icon name="layers" />
        Layers
      </Stub>
      <Stub label="More">
        <Icon name="more" />
      </Stub>
    </header>
  );
}
