// Prints a generated session's numbers: npm run session -- [seed] [symbol]
import { performance } from 'node:perf_hooks';
import { runnerImport } from 'vite';

const seed = Number(process.argv[2] ?? 1);
const symbol = process.argv[3] ?? 'SPY';
const { module: engine } = await runnerImport('/src/engine/index.ts');
const { module: analytics } = await runnerImport('/src/analytics/index.ts');

const config = engine.getSymbolConfig(symbol);
const today = new Date().toISOString().slice(0, 10);
const started = performance.now();
const session = engine.generateSession(seed, config, today);
const ms = performance.now() - started;
const { tape, days } = session;
const price = (t) => engine.formatPrice(t, config.tickSize);

console.log(`${config.symbol}  session ${seed}  generator ${session.generatorVersion}`);
console.log(`${tape.length.toLocaleString('en-US')} rows in ${ms.toFixed(0)} ms`);
console.log(`tape hash ${engine.tapeHash(tape)}\n`);
console.log(
  'day  date         open    high    low     close   volume   3min vol (median)  3min range',
);

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
for (const day of days) {
  const index = tape.secIndex.get(day.dayIndex);
  let high = -Infinity;
  let low = Infinity;
  let total = 0;
  const volumes = [];
  const ranges = [];
  for (let start = 0; start < engine.RTH_SECONDS; start += 180) {
    let barHigh = -Infinity;
    let barLow = Infinity;
    let volume = 0;
    for (let i = index[start]; i < index[start + 180]; i++) {
      volume += tape.bidVol[i] + tape.askVol[i];
      barHigh = Math.max(barHigh, tape.price[i]);
      barLow = Math.min(barLow, tape.price[i]);
    }
    volumes.push(volume);
    ranges.push(barHigh - barLow);
    high = Math.max(high, barHigh);
    low = Math.min(low, barLow);
    total += volume;
  }
  console.log(
    [
      String(day.dayIndex).padStart(3),
      day.date,
      ...[day.open, high, low, day.close].map((t) => price(t).padStart(7)),
      `${(total / 1e6).toFixed(1)}M`.padStart(7),
      `${(median(volumes) / 1e3).toFixed(0)}K`.padStart(8),
      `$${price(median(ranges))}`.padStart(19),
    ].join(' '),
  );
}

// The first bars of the session day, to check the bar builder by hand.
const mult = config.defaultTickMultiplier;
const bars = new analytics.BarSeries(tape, 3, mult).buildClosed({ day: 0, sec: 3 * 180 - 1 });
const strip = analytics.buildStrip(bars).slice(-3);
bars.slice(-3).forEach((bar, i) => {
  const cell = strip[i];
  console.log(
    `\n${engine.secToClock(bar.startSec)} 3min x${mult}  ` +
      `O ${price(bar.open)}  H ${price(bar.high)}  L ${price(bar.low)}  C ${price(bar.close)}`,
  );
  for (const row of [...bar.rows].reverse()) {
    console.log(`  ${price(row.price)}  ${String(row.bidVol).padStart(7)} x ${row.askVol}`);
  }
  console.log(
    `  Vol ${cell.volume}  Δ ${cell.delta}  Δ% ${(cell.deltaRatio * 100).toFixed(1)}  ` +
      `CVD ${cell.cvd}  Max ${cell.max}  Min ${cell.min}`,
  );
});

// Today's large orders, one line per cluster, iceberg or cross.
const groups = new Map();
for (const order of session.l3.filter((o) => o.day === 0)) {
  groups.set(order.groupId, [...(groups.get(order.groupId) ?? []), order]);
}
console.log(`\nLarge orders today: ${groups.size} groups (time, kind, price, side, count, shares)`);
for (const orders of groups.values()) {
  const [first] = orders;
  const sides = new Set(orders.map((o) => o.side));
  const main = first.kind === 'cross' ? 'both' : first.side;
  const mixed = first.kind !== 'cross' && sides.size > 1 ? ' (mixed)' : '';
  const shares = orders.reduce((a, o) => a + o.size, 0);
  console.log(
    `  ${engine.secToClock(Math.floor(first.ms / 1000))}  ${first.kind.padEnd(13)} ` +
      `${price(first.price)}  ${(main + mixed).padEnd(12)} x${String(orders.length).padEnd(3)} ${shares.toLocaleString('en-US')}`,
  );
}

console.log(
  '\nIceberg orders today (start, end, side, limit, total = executed + visible + hidden + cancelled)',
);
const n = (shares) => shares.toLocaleString('en-US');
for (const o of session.icebergs.filter((i) => i.day === 0)) {
  console.log(
    `  ${engine.secToClock(o.startSec)}-${engine.secToClock(o.endSec)}  ${o.side.padEnd(4)} ` +
      `${price(o.price)}  ${n(o.total)} = ${n(o.executed)} + ${n(o.visible)} + ${n(o.hidden)} + ${n(o.cancelled)}  ` +
      `${o.ending}${o.eventId === undefined ? '  (zone)' : ''}`,
  );
}
