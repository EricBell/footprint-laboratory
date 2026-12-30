import { useEffect, useRef } from 'react';
import { ChartEngine, chartData } from '../chart';
import { clockToSec } from '../engine';
import { useSessionStore } from '../state';

/** Until live playback (chunk 11): history plus day 0 up to the clock in Figure 1. */
const REVEALED = { day: 0, sec: clockToSec('14:29:13') };

export function ChartView() {
  const session = useSessionStore((s) => s.session);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<ChartEngine | null>(null);

  useEffect(() => {
    const chart = new ChartEngine(canvas.current as HTMLCanvasElement);
    engine.current = chart;
    return () => chart.destroy();
  }, []);

  useEffect(() => {
    if (session) engine.current?.setData(chartData(session, 3, REVEALED));
  }, [session]);

  return <canvas ref={canvas} className="chart" aria-label="Price chart" />;
}
