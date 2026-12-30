import type { Bar } from '../../analytics';
import { formatVolume } from '../../chart';
import { formatPrice } from '../../engine';

/** OHLC and volume of the hovered candle, or the newest one. */
export function InfoRow({ bar, tickSize }: { bar: Bar; tickSize: number }) {
  const direction = bar.close >= bar.open ? 'up' : 'down';
  const item = (label: string, value: string, className = '') => (
    <span>
      {label} <b className={className}>{value}</b>
    </span>
  );
  return (
    <div className="chip info-row">
      {item('O', formatPrice(bar.open, tickSize))}
      {item('H', formatPrice(bar.high, tickSize))}
      {item('L', formatPrice(bar.low, tickSize))}
      {item('C', formatPrice(bar.close, tickSize), direction)}
      {item('Vol', formatVolume(bar.volume))}
    </div>
  );
}
