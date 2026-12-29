export function LoadingScreen({ seed }: { seed: number }) {
  return (
    <div className="loading" role="status">
      <div className="spinner" aria-hidden="true" />
      <p>Generating session {seed}…</p>
    </div>
  );
}
