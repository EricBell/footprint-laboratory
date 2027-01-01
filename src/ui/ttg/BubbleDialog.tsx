/** The orders behind one marker, Figures 3 and 4. Only what has executed. */
import type { Bubble, BubbleKind } from '../../analytics';
import { formatVolume } from '../../chart';
import { formatPrice, secToClock } from '../../engine';
import { Icon } from './Controls';

const TITLES: Record<BubbleKind, string> = {
  instBuy: 'Inst Buy Whale',
  instSell: 'Inst Sell Whale',
  iceberg: 'Iceberg Absorption',
  cross: 'Crossing',
};
const ROWS = 6;

export function BubbleDialog({
  bubble,
  tickSize,
  at,
  onClose,
}: {
  bubble: Bubble;
  tickSize: number;
  /** The click, in chart pixels. */
  at: { x: number; y: number };
  onClose: () => void;
}) {
  const title = TITLES[bubble.kind];
  return (
    <section
      className={`popup orders ${bubble.kind}`}
      role="dialog"
      aria-label={title}
      style={{
        left: `max(8px, min(${at.x + 14}px, calc(100% - 356px)))`,
        top: `max(8px, min(${at.y - 20}px, calc(100% - 300px)))`,
      }}
    >
      <header>
        <h2>{title}</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <div className="field-row">
        <b>{title}</b>
        <span className="total">
          @ {formatPrice(bubble.price, tickSize)} · ×{bubble.count} ({formatVolume(bubble.shares)})
        </span>
      </div>
      <ol>
        {bubble.orders
          .slice(-ROWS)
          .reverse()
          .map((order) => (
            <li key={order.id}>
              <time>{secToClock(Math.floor(order.ms / 1000))}</time>
              <b>{order.size.toLocaleString('en-US')}</b>
              <span>🏛 INSTITUTIONAL {order.side.toUpperCase()} ORDER</span>
            </li>
          ))}
      </ol>
    </section>
  );
}
