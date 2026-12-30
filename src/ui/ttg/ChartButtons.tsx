import type { ChartEngine } from '../../chart';
import { Icon, Stub } from './Controls';

/** The buttons floating over the chart, and A / L / % under the price axis. */
export function ChartButtons({
  chart,
  autoFit,
}: {
  chart: () => ChartEngine | null;
  autoFit: boolean;
}) {
  const button = (label: string, icon: Parameters<typeof Icon>[0]['name'], act: () => void) => (
    <button type="button" className="icon-button" title={label} aria-label={label} onClick={act}>
      <Icon name={icon} />
    </button>
  );
  return (
    <>
      <div className="chip view-buttons">
        {button('Zoom out', 'zoomOut', () => chart()?.zoomOut())}
        {button('Zoom in', 'zoomIn', () => chart()?.zoomIn())}
        <span className="divider" />
        {button('Scroll left', 'left', () => chart()?.scroll(-1))}
        {button('Scroll right', 'right', () => chart()?.scroll(1))}
        <span className="divider" />
        {button('Reset view', 'reset', () => chart()?.reset())}
      </div>
      <button type="button" className="chip live-button" onClick={() => chart()?.goLive()}>
        Live <Icon name="arrow" />
      </button>
      <div className="axis-corner">
        <button
          type="button"
          className="ttg-button"
          title="Auto-fit prices"
          aria-pressed={autoFit}
          onClick={() => chart()?.setAutoFit(!autoFit)}
        >
          A
        </button>
        <Stub>L</Stub>
        <Stub>%</Stub>
      </div>
    </>
  );
}
