/**
 * Footprint cells in the four display modes, with the POC and big-cluster boxes
 * and the UA / EXH marks. Imbalance colors appear in Bid×Ask only.
 */
import {
  footprintMarks,
  type Bar,
  type BarRow,
  type CellMode,
  type FootprintMarks,
  type RowMarks,
} from '../../analytics';
import { formatDelta, formatVolume } from '../format';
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

interface CellContext {
  f: Frame;
  left: number;
  right: number;
  middle: number;
  gap: number;
  /** Font size. */
  size: number;
  maxSide: number;
  maxTotal: number;
  maxDelta: number;
}

type DrawCell = (c: CellContext, row: BarRow, marks: RowMarks, top: number, height: number) => void;

function cellText(
  c: CellContext,
  text: string,
  x: number,
  y: number,
  align: CanvasTextAlign,
  color: string | null = null,
): void {
  const { ctx } = c.f;
  ctx.font = `${color ? 'bold ' : ''}${c.size}px ${theme.font}`;
  ctx.fillStyle = color ?? theme.cellText;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

/** Bid bar leftwards and ask bar rightwards from the middle. */
const sideBars: DrawCell = (c, row, _marks, top, height) => {
  const { ctx } = c.f;
  const { left, right, middle, gap } = c;
  const bidWidth = Math.round((row.bidVol / c.maxSide) * (middle - gap - left));
  const askWidth = Math.round((row.askVol / c.maxSide) * (right - middle - gap));
  ctx.fillStyle = theme.cellBid;
  ctx.fillRect(middle - gap - bidWidth, top, bidWidth, height);
  ctx.fillStyle = theme.cellAsk;
  ctx.fillRect(middle + gap, top, askWidth, height);
};

const CELLS: Record<CellMode, DrawCell> = {
  bidAsk(c, row, marks, top, height) {
    sideBars(c, row, marks, top, height);
    const pad = Math.round(3 * c.f.dpr);
    const y = top + height / 2;
    const sell = marks.sellImbalance ? theme.sellText : null;
    const buy = marks.buyImbalance ? theme.buyText : null;
    cellText(c, formatVolume(row.bidVol), c.middle - pad, y, 'right', sell);
    cellText(c, formatVolume(row.askVol), c.middle + pad, y, 'left', buy);
  },
  delta(c, row, _marks, top, height) {
    const { ctx } = c.f;
    const delta = row.askVol - row.bidVol;
    if (delta !== 0) {
      ctx.save();
      ctx.globalAlpha = 0.25 + 0.75 * (Math.abs(delta) / c.maxDelta);
      ctx.fillStyle = delta > 0 ? theme.cellAsk : theme.cellBid;
      ctx.fillRect(c.left, top, c.right - c.left, height);
      ctx.restore();
    }
    const traded = row.bidVol + row.askVol > 0;
    cellText(c, traded ? formatDelta(delta) : '-', c.middle, top + height / 2, 'center');
  },
  volume(c, row, _marks, top, height) {
    const { ctx } = c.f;
    const total = row.bidVol + row.askVol;
    ctx.fillStyle = theme.cellVolume;
    ctx.fillRect(c.left, top, Math.round((total / c.maxTotal) * (c.right - c.left)), height);
    cellText(c, formatVolume(total), c.middle, top + height / 2, 'center');
  },
  profile(c, row, marks, top, height) {
    sideBars(c, row, marks, top, height);
    c.f.ctx.fillStyle = theme.axisLine;
    c.f.ctx.fillRect(c.middle, top, Math.max(1, Math.floor(c.f.dpr)), height);
  },
};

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
  const gap = Math.max(1, Math.floor(dpr));
  const rowHeight = Math.abs(rowEdges(f, 0)[1] - rowEdges(f, 0)[0]);
  const size = Math.min(11 * dpr, rowHeight - gap);
  // Shading and bar lengths are proportional to the bar's largest row.
  const largest = (of: (row: BarRow) => number) => Math.max(1, ...bar.rows.map(of));
  const cell: CellContext = {
    f,
    left,
    right,
    middle: Math.round((left + right) / 2),
    gap,
    size,
    maxSide: largest((r) => Math.max(r.bidVol, r.askVol)),
    maxTotal: largest((r) => r.bidVol + r.askVol),
    maxDelta: largest((r) => Math.abs(r.askVol - r.bidVol)),
  };

  ctx.textBaseline = 'middle';
  bar.rows.forEach((row, r) => {
    const [top, bottom] = rowEdges(f, row.price);
    const height = Math.max(1, bottom - top - gap);
    ctx.fillStyle = theme.cell;
    ctx.fillRect(left, top, right - left, height);
    const rowMarks = marks.rows[r] as RowMarks;
    CELLS[f.settings.cellMode](cell, row, rowMarks, top, height);
  });

  const box = (price: number, color: string, inset: number) => {
    const [top, bottom] = rowEdges(f, price);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, Math.round(1.5 * dpr));
    ctx.strokeRect(
      left + 0.5 + inset,
      top + 0.5 + inset,
      right - left - 1 - 2 * inset,
      bottom - top - gap - 1 - 2 * inset,
    );
  };
  bar.rows.forEach((row, r) => {
    if (marks.rows[r]?.bigCluster) box(row.price, theme.bigCluster, 0);
  });
  const poc = bar.rows[marks.poc];
  // Inside the white box when the row has both.
  if (poc) box(poc.price, theme.poc, marks.rows[marks.poc]?.bigCluster ? Math.round(2 * dpr) : 0);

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
