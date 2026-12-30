import { useEffect } from 'react';
import { useSessionStore } from '../state';
import { ChartView } from './ChartView';
import { DebugPanel } from './DebugPanel';
import { LoadingScreen } from './LoadingScreen';

export function App() {
  const status = useSessionStore((s) => s.status);
  const seed = useSessionStore((s) => s.seed);
  const load = useSessionStore((s) => s.load);

  useEffect(() => {
    const state = useSessionStore.getState();
    if (state.status === 'idle') void load(state.seed);
  }, [load]);

  return (
    <main>
      <ChartView />
      <DebugPanel />
      {(status === 'idle' || status === 'loading') && <LoadingScreen seed={seed} />}
    </main>
  );
}
