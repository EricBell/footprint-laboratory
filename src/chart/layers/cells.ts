/** Bid×Ask footprint cells, POC box, imbalance colors and UA / EXH tags. */
import { footprintMarks, type Bar, type FootprintMarks } from '../../analytics';
import { formatVolume } from '../format';
import { priceToY } from '../scales';
import { theme } from '../theme';
import type { Frame } from './frame';

export function drawCells(f: Frame): void {
  for (let i = f.from; i < f.to; i++) {
    const bar = f.data.bars[i];
    if (!bar) continue;
    const marks = footprintMarks(bar, f.settings);
    const left = Math.round(f.x(i) - f.barWidth / 2);
    drawPriceBar(f, bar, left);
    const grid = {
      left: left + Math.round(11 * f.dpr),
      right: left + Math.round(f.barWidth - 3 * f.dpr),
    };
    drawGrid(f, bar, marks, grid.left, grid.right);
    drawTags(f, bar, marks, (grid.left + grid.right) / 2);
  }
}

/** Pixel rows of one cell: centered on the prices it holds. */
function rowEdges(f: Frame, price: number): [number, number] {
  const top = Math.round(priceToY(f.scale, price + f.data.tickMult - 0.5));
  const bottom = Math.round(priceToY(f.scale, price - 0.5));
  return [top, bottom];
}

/** The thin candle left of the grid. */
function drawPriceBar(f: Frame, bar: Bar, left: number): void {
  const wick = Math.max(1, Math.floor(f.dpr));
  const body = wick * 4;
  const x = left + Math.round(5 * f.dpr);
  const y = (price: number) => Math.round(priceToY(f.scale, price));
  f.ctx.fillStyle = bar.close >= bar.open ? theme.up : theme.down;
  f.ctx.fillRect(x - Math.floor(wick / 2), y(bar.high), wick, y(bar.low) - y(bar.high));
  const top = y(Math.max(bar.open, bar.close));
  const bottom = y(Math.min(bar.open, bar.close));
  f.ctx.fillRect(x - body / 2, top, body, Math.max(wick, bottom - top));
}

function drawGrid(f: Frame, bar: Bar, marks: FootprintMarks, left: number, right: number): void {
  const { ctx, dpr } = f;
  const middle = Math.round((left + right) / 2);
  const gap = Math.max(1, Math.floor(dpr));
  // Shading is proportional to the bar's largest side.
  const max = Math.max(...bar.rows.map((r) => Math.max(r.bidVol, r.askVol)));
  const rowHeight = Math.abs(rowEdges(f, 0)[1] - rowEdges(f, 0)[0]);
  const size = Math.min(11 * dpr, rowHeight - gap);
  const pad = Math.round(3 * dpr);

  ctx.textBaseline = 'middle';
  bar.rows.forEach((row, r) => {
    const [top, bottom] = rowEdges(f, row.price);
    const height = Math.max(1, bottom - top - gap);
    ctx.fillStyle = theme.cell;
    ctx.fillRect(left, top, right - left, height);
    const bidWidth = Math.round((row.bidVol / max) * (middle - gap - left));
    const askWidth = Math.round((row.askVol / max) * (right - middle - gap));
    ctx.fillStyle = theme.cellBid;
    ctx.fillRect(middle - gap - bidWidth, top, bidWidth, height);
    ctx.fillStyle = theme.cellAsk;
    ctx.fillRect(middle + gap, top, askWidth, height);

    const rowMarks = marks.rows[r];
    const y = top + height / 2;
    const text = (shares: number, x: number, align: CanvasTextAlign, color: string | null) => {
      ctx.font = `${color ? 'bold ' : ''}${size}px ${theme.font}`;
      ctx.fillStyle = color ?? theme.cellText;
      ctx.textAlign = align;
      ctx.fillText(formatVolume(shares), x, y);
    };
    text(row.bidVol, middle - pad, 'right', rowMarks?.sellImbalance ? theme.sellText : null);
    text(row.askVol, middle + pad, 'left', rowMarks?.buyImbalance ? theme.buyText : null);
  });

  const poc = bar.rows[marks.poc];
  if (poc) {
    const [top, bottom] = rowEdges(f, poc.price);
    ctx.strokeStyle = theme.poc;
    ctx.lineWidth = Math.max(1, Math.round(1.5 * dpr));
    ctx.strokeRect(left + 0.5, top + 0.5, right - left - 1, bottom - top - gap - 1);
  }

  // A dot beside the exhausted row.
  const dot = (price: number) => {
    const [top, bottom] = rowEdges(f, price);
    ctx.fillStyle = theme.exhaustion;
    ctx.beginPath();
    ctx.arc(right - 3 * dpr, (top + bottom) / 2, 2.5 * dpr, 0, 2 * Math.PI);
    ctx.fill();
  };
  if (marks.exhaustionHigh) dot((bar.rows.at(-1) as Bar['rows'][number]).price);
  if (marks.exhaustionLow) dot((bar.rows[0] as Bar['rows'][number]).price);
}

/** UA and EXH above the high and below the low. */
function drawTags(f: Frame, bar: Bar, marks: FootprintMarks, center: number): void {
  const { ctx, dpr } = f;
  ctx.font = `bold ${10 * dpr}px ${theme.font}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const draw = (unfinished: boolean, exhaustion: boolean, y: number) => {
    const tags = [
      ...(unfinished ? [['UA', theme.unfinished] as const] : []),
      ...(exhaustion ? [['EXH', theme.exhaustion] as const] : []),
    ];
    const space = 5 * dpr;
    const width = tags.reduce((w, [text]) => w + ctx.measureText(text).width + space, -space);
    let x = center - width / 2;
    for (const [text, color] of tags) {
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
      x += ctx.measureText(text).width + space;
    }
  };
  const [top] = rowEdges(f, (bar.rows.at(-1) as Bar['rows'][number]).price);
  const [, bottom] = rowEdges(f, (bar.rows[0] as Bar['rows'][number]).price);
  draw(marks.unfinishedHigh, marks.exhaustionHigh, top - 7 * dpr);
  draw(marks.unfinishedLow, marks.exhaustionLow, bottom + 7 * dpr);
}
