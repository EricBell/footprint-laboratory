import { useEffect } from 'react';
import { useDrillStore, useHistoryStore, useSessionStore, useTradingStore } from '../state';
import { ChartView } from './ChartView';
import { DrillWindow, SessionPanel, TradeWindow } from './lab';
import { LoadingScreen } from './LoadingScreen';

export function App() {
  const status = useSessionStore((s) => s.status);
  const seed = useSessionStore((s) => s.seed);
  const load = useSessionStore((s) => s.load);

  useEffect(() => {
    const state = useSessionStore.getState();
    if (state.status === 'idle') void load(state.seed);
  }, [load]);

  useEffect(() => {
    void useTradingStore.getState().hydrate();
    void useDrillStore.getState().hydrate();
    void useHistoryStore.getState().hydrate();
  }, []);

  // Leaving with a position open books it at the last saved quote: ask first.
  const holding = useTradingStore((s) => s.positions.length > 0);
  useEffect(() => {
    if (!holding) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [holding]);

  return (
    <main>
      <ChartView />
      <SessionPanel />
      <TradeWindow />
      <DrillWindow />
      {(status === 'idle' || status === 'loading') && <LoadingScreen seed={seed} />}
    </main>
  );
}
