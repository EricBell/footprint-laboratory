/** The TTG-style screen: the chrome around the canvas chart. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Timeframe } from '../analytics';
import { ChartEngine, chartData } from '../chart';
import { clockToSec, formatPrice } from '../engine';
import { useSessionStore } from '../state';
import { BottomBar, ChartButtons, IndicatorTags, InfoRow, TopBar } from './ttg';

/** Until live playback (chunk 11): history plus day 0 up to the clock in Figure 1. */
const REVEALED = { day: 0, sec: clockToSec('14:29:13') };

export function ChartView() {
  const session = useSessionStore((s) => s.session);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<ChartEngine | null>(null);
  const [timeframe, setTimeframe] = useState<Timeframe>(3);
  const [hovered, setHovered] = useState<number | null>(null);
  const [autoFit, setAutoFit] = useState(true);
  const data = useMemo(
    () => (session ? chartData(session, timeframe, REVEALED) : null),
    [session, timeframe],
  );

  useEffect(() => {
    const chart = new ChartEngine(canvas.current as HTMLCanvasElement, {
      onHover: setHovered,
      onAutoFit: setAutoFit,
    });
    engine.current = chart;
    return () => chart.destroy();
  }, []);

  useEffect(() => {
    if (data) engine.current?.setData(data);
  }, [data]);

  const chart = useCallback(() => engine.current, []);
  const bar = data?.bars[hovered ?? -1] ?? data?.bars.at(-1);
  const last = data?.bars.at(-1)?.close;
  const previousClose = session?.days.at(-2)?.close;

  return (
    <div className="screen">
      <TopBar
        symbol={data?.symbol ?? ''}
        price={data && last !== undefined ? formatPrice(last, data.tickSize) : ''}
        rising={(last ?? 0) >= (previousClose ?? 0)}
        timeframe={timeframe}
        onTimeframe={setTimeframe}
      />
      <div className="chart-area">
        <canvas ref={canvas} className="chart" aria-label="Price chart" />
        <div className="chart-header">
          {data && bar && <InfoRow bar={bar} tickSize={data.tickSize} />}
          <IndicatorTags />
        </div>
        <ChartButtons chart={chart} autoFit={autoFit} />
      </div>
      <BottomBar sec={REVEALED.sec} chart={chart} autoFit={autoFit} />
    </div>
  );
}
