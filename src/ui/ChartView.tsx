/** The TTG-style screen: the chrome around the canvas chart. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarCache, type TickMultiplier, type Timeframe } from '../analytics';
import { ChartEngine, chartData, tradeOverlay } from '../chart';
import { RTH_LAST_SEC, RTH_SECONDS, formatPrice, getSymbolConfig } from '../engine';
import {
  useDrillStore,
  useHistoryStore,
  useReplayStore,
  usePlaybackStore,
  useSessionStore,
  useSettingsStore,
  useTradingStore,
} from '../state';
import { ANSWER_NAMES, eventDrill, explain } from '../training';
import {
  BottomBar,
  BubbleDialog,
  ChartButtons,
  FootprintSettingsDialog,
  IndicatorTags,
  InfoRow,
  LayersPanel,
  TopBar,
} from './ttg';

/** `?debug` shades the hidden events, to tune them by eye. */
const debug = new URLSearchParams(window.location.search).has('debug');

export function ChartView() {
  const liveSession = useSessionStore((s) => s.session);
  const livePlayback = usePlaybackStore((s) => s.state);
  const liveSec = usePlaybackStore((s) => s.sec);
  const replay = useHistoryStore((s) => s.replay);
  const replayState = useReplayStore((s) => s.state);
  const replaySec = useReplayStore((s) => s.sec);
  const playback = replay ? replayState : livePlayback;
  const drill = useDrillStore((s) => s.current);
  // A practice drill shows its own session; the live one waits, unchanged.
  const practice = drill?.mode === 'practice' ? drill : null;
  /** True while the chart shows something other than the live session. */
  const away = replay !== null || practice !== null;
  const session = replay ? replay.session : practice ? practice.session : liveSession;
  const sec = replay ? replaySec : practice ? practice.drill.sec : liveSec;
  const notes = useMemo(
    () =>
      replay?.record.answers.map((a) => ({
        sec: a.sec,
        price: a.price,
        right: a.chosen === a.answer,
        text:
          a.chosen === a.answer
            ? `✓ ${ANSWER_NAMES[a.answer]}`
            : `✗ ${ANSWER_NAMES[a.chosen]} · was ${ANSWER_NAMES[a.answer]}`,
      })),
    [replay],
  );
  /** The event whose explanation is open in a replay. */
  const [eventId, setEventId] = useState<number | null>(null);
  const openEvent = replay?.session.events.find((e) => e.id === eventId);
  const answered = drill !== null && drill.chosen !== null;
  const highlight = useMemo(
    () =>
      drill && answered
        ? { fromSec: drill.drill.fromSec, toSec: drill.drill.sec, price: drill.drill.price }
        : null,
    [drill, answered],
  );
  // `?debug` would give away an open drill.
  const shading = debug && (drill === null || answered);
  const footprint = useSettingsStore((s) => s.footprint);
  const layers = useSettingsStore((s) => s.layers);
  const indicators = useSettingsStore((s) => s.indicators);
  const emaPeriod = indicators.ema.period;
  const openingRangeSec = useSettingsStore((s) => s.lab.orbEndSec);
  const showEma = indicators.ema.added && indicators.ema.visible;
  const showVwap = indicators.vwap.added && indicators.vwap.visible;
  // What Auto last picked; the chart reports it as the price scale changes.
  const [autoMult, setAutoMult] = useState<TickMultiplier>(2);
  const tickMult = footprint.tickMultiplier === 'auto' ? autoMult : footprint.tickMultiplier;
  const [popup, setPopup] = useState<'layers' | 'settings' | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const header = useRef<HTMLDivElement>(null);
  const engine = useRef<ChartEngine | null>(null);
  const [timeframe, setTimeframe] = useState<Timeframe>(3);
  const [hovered, setHovered] = useState<number | null>(null);
  const [autoFit, setAutoFit] = useState(true);
  /** The marker whose orders are open, and where it was clicked. */
  const [picked, setPicked] = useState<{ key: string; x: number; y: number } | null>(null);
  const markers = layers.orderFlow ? layers.markerLayout : null;
  const cache = useMemo(() => (session ? new BarCache(session.tape) : null), [session]);
  const playing = !practice && (playback === 'running' || playback === 'paused');
  const data = useMemo(
    () =>
      session && cache
        ? chartData(
            session,
            timeframe,
            { day: 0, sec },
            {
              cache,
              tickMult,
              emaPeriod,
              openingRangeSec,
              debug: shading && !replay,
              answerKey: replay !== null,
              notes,
              markers,
              highlight,
              countdown: playing,
            },
          )
        : null,
    [
      session,
      cache,
      timeframe,
      tickMult,
      emaPeriod,
      openingRangeSec,
      shading,
      markers,
      highlight,
      notes,
      replay,
      sec,
      playing,
    ],
  );
  /** What the chart last showed: a new session or timeframe resets the view. */
  const shown = useRef<{ cache: BarCache; timeframe: Timeframe } | null>(null);

  useEffect(() => {
    const chart = new ChartEngine(canvas.current as HTMLCanvasElement, {
      onHover: setHovered,
      onAutoFit: setAutoFit,
      onTickMult: setAutoMult,
      onBubble: setPicked,
      onEvent: setEventId,
    });
    engine.current = chart;
    return () => {
      chart.destroy();
      shown.current = null;
    };
  }, []);

  // The tags wrap on a narrow window, so the header's height is measured.
  useEffect(() => {
    const element = header.current as HTMLDivElement;
    const observer = new ResizeObserver(() =>
      engine.current?.setHeaderHeight(element.offsetTop + element.offsetHeight),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!data || !cache) return;
    const last = shown.current;
    const reset = last?.cache !== cache || last.timeframe !== data.timeframe;
    shown.current = { cache, timeframe: data.timeframe };
    engine.current?.setData(data, reset);
  }, [data, cache]);

  // After the engine exists (the effects run in order).
  useEffect(() => {
    engine.current?.setSettings(footprint, layers.strip, { ema: showEma, vwap: showVwap });
  }, [footprint, layers.strip, showEma, showVwap]);

  useEffect(() => {
    void useSettingsStore.getState().hydrate();
  }, []);

  const positions = useTradingStore((s) => s.positions);
  const runTrades = useTradingStore((s) => s.runTrades);
  const symbol = session?.symbol;
  useEffect(() => {
    if (!symbol) return;
    let overlay = tradeOverlay(symbol, positions, runTrades);
    if (replay) {
      const { marks } = tradeOverlay(symbol, [], replay.record.trades);
      overlay = { marks: marks.filter((mark) => mark.sec <= replaySec), lines: [] };
    } else if (practice) {
      overlay = { marks: [], lines: [] };
    }
    engine.current?.setTrades(overlay);
  }, [symbol, positions, runTrades, practice, replay, replaySec]);

  // A marker that a new layout, timeframe or session no longer has just closes.
  const openBubble = data?.bubbles.find((b) => b.key === picked?.key) ?? null;
  const openKey = openBubble?.key ?? null;
  useEffect(() => {
    engine.current?.selectBubble(openKey);
  }, [openKey]);

  useEffect(() => {
    if (!popup && !openKey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setPopup(null);
      setPicked(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [popup, openKey]);

  const chart = useCallback(() => engine.current, []);
  const barIndex = data?.bars[hovered ?? -1] ? (hovered as number) : (data?.bars.length ?? 0) - 1;
  const bar = data?.bars[barIndex];
  const last = data?.bars.at(-1)?.close;
  const previousClose = session?.days.at(-2)?.close;
  // 09:30:00 before the start; 16:00:00 once the last second has played out.
  const clockSec =
    !away && playback === 'ended' && sec === RTH_LAST_SEC ? RTH_SECONDS : Math.max(0, sec);

  return (
    <div className="screen">
      <TopBar
        symbol={data?.symbol ?? ''}
        price={data && last !== undefined ? formatPrice(last, data.tickSize) : ''}
        rising={(last ?? 0) >= (previousClose ?? 0)}
        timeframe={timeframe}
        onTimeframe={setTimeframe}
        playback={playback}
        replay={replay !== null}
        layerCount={Number(layers.orderFlow) + Number(layers.strip)}
        layersOpen={popup === 'layers'}
        onLayers={() => setPopup((p) => (p === 'layers' ? null : 'layers'))}
      />
      <div className="chart-area">
        <canvas ref={canvas} className="chart" aria-label="Price chart" />
        <div ref={header} className="chart-header">
          {data && bar && <InfoRow bar={bar} tickSize={data.tickSize} />}
          <IndicatorTags
            ema={data?.ema[barIndex] ?? null}
            vwap={data?.vwap[barIndex] ?? null}
            tickSize={data?.tickSize ?? 0}
          />
        </div>
        {practice && <div className="practice-banner">PRACTICE · not your session</div>}
        {replay && openEvent && (
          <div className="event-note" role="dialog" aria-label="Event">
            <button type="button" aria-label="Close" onClick={() => setEventId(null)}>
              ✕
            </button>
            <b>{ANSWER_NAMES[openEvent.type]}</b>
            <p>
              {explain(
                eventDrill(replay.session, openEvent),
                getSymbolConfig(replay.session.symbol).tickSize,
              )}
            </p>
          </div>
        )}
        <ChartButtons chart={chart} autoFit={autoFit} />
        {openBubble && picked && data && (
          <BubbleDialog
            bubble={openBubble}
            tickSize={data.tickSize}
            at={picked}
            onClose={() => setPicked(null)}
          />
        )}
        {popup === 'layers' && (
          <LayersPanel onClose={() => setPopup(null)} onSettings={() => setPopup('settings')} />
        )}
        {popup === 'settings' && (
          <FootprintSettingsDialog autoMultiplier={tickMult} onClose={() => setPopup(null)} />
        )}
      </div>
      <BottomBar sec={clockSec} chart={chart} autoFit={autoFit} />
    </div>
  );
}
