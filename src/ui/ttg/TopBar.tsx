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
  replay,
  layerCount,
  layersOpen,
  onLayers,
}: {
  symbol: string;
  price: string;
  /** Against the previous day's close. */
  rising: boolean;
  timeframe: Timeframe;
  onTimeframe: (timeframe: Timeframe) => void;
  playback: PlaybackState;
  replay: boolean;
  /** Layers switched on. */
  layerCount: number;
  layersOpen: boolean;
  onLayers: () => void;
}) {
  return (
    <header className="ttg-bar ttg-top">
      <Stub className="ttg-button outlined">
        <span className="symbol-badge" />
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
        <span className="chevron">
          <Icon name="right" />
        </span>
      </Stub>
      <span className="divider" />
      <span className={`live-badge ${replay ? 'paused' : playback}`}>
        ● {replay ? 'REPLAY' : BADGE[playback]}
      </span>
      <span className="spacer" />
      <button
        type="button"
        className="ttg-button outlined layers-button"
        aria-expanded={layersOpen}
        onClick={onLayers}
      >
        <Icon name="layers" />
        Layers
        {layerCount > 0 && <span className="count">{layerCount}</span>}
      </button>
      <Stub label="More">
        <Icon name="more" />
      </Stub>
    </header>
  );
}
