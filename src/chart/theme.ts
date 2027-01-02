/** Colors sampled from Figure 1 (docs/reference/fig1-chart.png). */
export const theme = {
  background: '#0c0c0e',
  grid: '#17171a',
  axisLine: '#36363e',
  axisText: '#a1a1aa',
  /** Date labels on the time axis. */
  axisTextStrong: '#e4e4e7',
  up: '#43c592',
  /** Behind the last price. */
  tagUp: '#14382e',
  tagDown: '#451f27',
  down: '#e26678',
  volumeUp: '#15413e',
  volumeDown: '#5a2525',
  cell: '#17171c',
  cellBid: '#5e2c37',
  cellAsk: '#1f5c4a',
  cellText: '#e4e4ea',
  /** Volume-mode histogram. */
  cellVolume: '#2c4a72',
  bigCluster: '#f4f4f5',
  buyText: '#56e8ae',
  sellText: '#ff8794',
  poc: '#e0aa2e',
  unfinished: '#f2bd36',
  exhaustion: '#b98af0',
  cvd: '#d9a21f',
  ema: '#12e612',
  vwap: '#f472b6',
  orh: '#4be3f5',
  /** Support and resistance. */
  level: '#26a69a',
  iceberg: '#4be3f5',
  icebergFill: '#10363f',
  cross: '#a1a1aa',
  /** The candles of an answered drill. */
  highlight: '#ffb74d',
  /** The `?debug` event spans. */
  debug: '#8ab4ff',
  /** The `?debug` level-reaction spans. */
  debugLevel: '#ffb86b',
  crosshair: '#6b6b74',
  crosshairTag: '#3f3f46',
  crosshairText: '#f4f4f5',
  watermark: 'rgba(255, 255, 255, 0.05)',
  font: "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
} as const;
