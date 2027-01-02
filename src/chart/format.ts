/** Share counts as the chart shows them: `-`, `336`, `4.5K`, `130.0K`, `1.1M`. */
export function formatVolume(shares: number): string {
  const n = Math.round(shares);
  if (n === 0) return '-';
  const size = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (size < 1000) return `${n}`;
  // From 999,950 up, one decimal of K would read "1000.0K".
  if (size < 999_950) return `${sign}${(size / 1000).toFixed(1)}K`;
  return `${sign}${(size / 1_000_000).toFixed(1)}M`;
}

/** A change in shares: `+147.4K`, `-12.3K`, `0`. */
export function formatDelta(shares: number): string {
  const n = Math.round(shares);
  if (n === 0) return '0';
  return `${n > 0 ? '+' : ''}${formatVolume(n)}`;
}

/** Time left in a bar of `barSeconds` at session second `sec`, as mm:ss (HANDOFF §7). */
export function formatCountdown(barSeconds: number, sec: number): string {
  const left = barSeconds - (sec % barSeconds);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(left / 60))}:${pad(left % 60)}`;
}

/** Cents as dollars: `$1,234.50`, `-$45.00`; with `signed`, `+$45.00`. */
export function formatMoney(cents: number, signed = false): string {
  const dollars = (Math.abs(cents) / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const sign = Math.round(cents) < 0 ? '-' : signed ? '+' : '';
  return `${sign}$${dollars}`;
}
