/**
 * Owns the canvas, the viewport and the render loop (HANDOFF §8). Not React.
 * It draws only when something changed, at most once per animation frame.
 */
import { DEFAULT_FOOTPRINT_SETTINGS } from '../analytics';
import type { ChartData } from './data';
import {
  drawAxes,
  drawCandles,
  drawCells,
  drawGrid,
  drawStrip,
  drawVolumeBars,
  drawWatermark,
  type Frame,
} from './layers';
import { cellsReadable, stripHeight } from './layout';
import { fitRange, shiftRange, stretchRange, type PriceRange } from './priceRange';
import { priceLabels, timeLabels, type PriceScale } from './scales';
import { theme } from './theme';
import {
  barAt,
  clampViewport,
  toNewest,
  indexToX,
  initialViewport,
  pan,
  resetBarWidth,
  stretchTime,
  visibleRange,
  zoomAt,
  type Viewport,
} from './viewport';

/** CSS pixels. */
const PRICE_AXIS_WIDTH = 68;
const TIME_AXIS_HEIGHT = 28;
/** Empty share of the plot above the highest visible price and below the lowest. */
const TOP_PADDING = 0.11;
const BOTTOM_PADDING = 0.1;
const WHEEL_ZOOM_SPEED = 0.0015;
const WHEEL_LINE_PX = 16;

/** A button press zooms by this factor, or scrolls this share of the plot. */
const ZOOM_STEP = 1.25;
const SCROLL_SHARE = 0.2;

/** What the chrome around the chart needs to hear about. */
export interface ChartEvents {
  /** The bar under the pointer, or null. */
  onHover?: (index: number | null) => void;
  onAutoFit?: (on: boolean) => void;
}

type DragTarget = 'plot' | 'priceAxis' | 'timeAxis';
const HOVER_CURSOR: Record<DragTarget, string> = {
  plot: '',
  priceAxis: 'ns-resize',
  timeAxis: 'ew-resize',
};

export class ChartEngine {
  private readonly ctx: CanvasRenderingContext2D;
  private data: ChartData | null = null;
  private view: Viewport = initialViewport(0);
  private cssWidth = 0;
  private dpr = 1;
  private frameRequest = 0;
  /** Null while auto-fit is on. */
  private manualRange: PriceRange | null = null;
  private drag: { target: DragTarget; x: number; y: number } | null = null;
  private readonly observer: ResizeObserver;
  private readonly listeners = new AbortController();

  private hovered: number | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly events: ChartEvents = {},
  ) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D canvas is not available');
    this.ctx = ctx;

    this.observer = new ResizeObserver(([entry]) => entry && this.resize(entry));
    try {
      // Reports the exact device pixel size, and fires when the scaling changes.
      this.observer.observe(canvas, { box: 'device-pixel-content-box' });
    } catch {
      this.observer.observe(canvas);
    }

    const { signal } = this.listeners;
    canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false, signal });
    canvas.addEventListener('pointerdown', (e) => this.onPointerDown(e), { signal });
    canvas.addEventListener('pointermove', (e) => this.onPointerMove(e), { signal });
    canvas.addEventListener('pointerleave', () => this.hover(null), { signal });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      canvas.addEventListener(type, () => this.endDrag(), { signal });
    }
    canvas.addEventListener('dblclick', (e) => this.onDoubleClick(e), { signal });
  }

  /**
   * New bars. `reset` goes back to the newest ones with auto-fit on, as for a
   * new session.
   */
  setData(data: ChartData, reset = true): void {
    this.data = data;
    if (reset) {
      this.view = initialViewport(data.bars.length);
      this.setManualRange(null);
      this.hover(null);
    }
    this.requestRender();
  }

  zoomIn(): void {
    this.zoom(ZOOM_STEP);
  }

  zoomOut(): void {
    this.zoom(1 / ZOOM_STEP);
  }

  /** -1 shows earlier bars, 1 later ones. */
  scroll(direction: -1 | 1): void {
    this.update(pan(this.view, -direction * this.plotWidth * SCROLL_SHARE));
  }

  /** The starting view: newest bars, default width, auto-fit. */
  reset(): void {
    if (this.data) this.setData(this.data);
  }

  /** Back to the newest bars. */
  goLive(): void {
    if (this.data) this.update(toNewest(this.view, this.data.bars.length));
  }

  /** Turning auto-fit off keeps the prices now on screen. */
  setAutoFit(on: boolean): void {
    this.setManualRange(on ? null : this.priceRange());
    this.requestRender();
  }

  destroy(): void {
    this.listeners.abort();
    this.observer.disconnect();
    cancelAnimationFrame(this.frameRequest);
    this.frameRequest = 0;
  }

  private zoom(factor: number): void {
    this.update(zoomAt(this.view, factor, this.plotWidth / 2, this.plotWidth));
  }

  private setManualRange(range: PriceRange | null): void {
    const wasAuto = this.manualRange === null;
    this.manualRange = range;
    if (wasAuto !== (range === null)) this.events.onAutoFit?.(range === null);
  }

  private hover(index: number | null): void {
    if (index === this.hovered) return;
    this.hovered = index;
    this.events.onHover?.(index);
  }

  private get plotWidth(): number {
    return Math.max(0, this.cssWidth - PRICE_AXIS_WIDTH);
  }

  private resize(entry: ResizeObserverEntry): void {
    const { width, height } = entry.contentRect;
    const device = entry.devicePixelContentBoxSize?.[0];
    this.cssWidth = width;
    this.dpr = device && width > 0 ? device.inlineSize / width : window.devicePixelRatio;
    this.canvas.width = device?.inlineSize ?? Math.round(width * this.dpr);
    this.canvas.height = device?.blockSize ?? Math.round(height * this.dpr);
    // Resizing clears the canvas, so draw now to avoid a blank frame.
    this.render();
  }

  private update(view: Viewport): void {
    if (!this.data) return;
    this.view = clampViewport(view, this.data.bars.length, this.plotWidth);
    this.requestRender();
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    const unit = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? WHEEL_LINE_PX : 1;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      this.update(pan(this.view, -e.deltaX * unit));
      return;
    }
    const x = Math.min(e.offsetX, this.plotWidth);
    const factor = Math.exp(-e.deltaY * unit * WHEEL_ZOOM_SPEED);
    this.update(zoomAt(this.view, factor, x, this.plotWidth));
  }

  /** Height of the price plot, above the strip and the time axis. */
  private get plotCssHeight(): number {
    const strip = stripHeight(this.view.barWidth, DEFAULT_FOOTPRINT_SETTINGS);
    return this.canvas.clientHeight - TIME_AXIS_HEIGHT - strip;
  }

  /** What is under the pointer. The corner between the axes counts as the plot. */
  private targetAt(e: MouseEvent): DragTarget {
    // Beside the strip there is no price axis to drag.
    if (e.offsetX >= this.plotWidth && e.offsetY >= this.plotCssHeight) return 'plot';
    const right = e.offsetX >= this.plotWidth;
    const below = e.offsetY >= this.canvas.clientHeight - TIME_AXIS_HEIGHT;
    if (right === below) return 'plot';
    return right ? 'priceAxis' : 'timeAxis';
  }

  /** The price range on screen: the user's, or fitted to the visible bars. */
  private priceRange(): PriceRange | null {
    if (this.manualRange || !this.data) return this.manualRange;
    const [from, to] = visibleRange(this.view, this.data.bars.length, this.plotWidth);
    return fitRange(this.data.bars, from, to);
  }

  private onPointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    const target = this.targetAt(e);
    this.drag = { target, x: e.clientX, y: e.clientY };
    this.canvas.setPointerCapture(e.pointerId);
    this.canvas.style.cursor = target === 'plot' ? 'grabbing' : HOVER_CURSOR[target];
  }

  private onPointerMove(e: PointerEvent): void {
    const { drag } = this;
    if (this.data) {
      this.hover(barAt(this.view, e.offsetX, this.data.bars.length, this.plotWidth));
    }
    if (!drag) {
      this.canvas.style.cursor = HOVER_CURSOR[this.targetAt(e)];
      return;
    }
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (drag.target === 'timeAxis') {
      this.update(stretchTime(this.view, dx, this.plotWidth));
      return;
    }
    if (drag.target === 'priceAxis') {
      // Stretching switches auto-fit off; a click without movement doesn't.
      const range = this.priceRange();
      if (range && dy !== 0) {
        this.setManualRange(stretchRange(range, dy));
        this.requestRender();
      }
      return;
    }
    if (this.manualRange) {
      const height = this.plotCssHeight * (1 - TOP_PADDING - BOTTOM_PADDING);
      this.manualRange = shiftRange(this.manualRange, dy, height);
    }
    this.update(pan(this.view, dx));
  }

  private onDoubleClick(e: MouseEvent): void {
    const target = this.targetAt(e);
    if (target === 'timeAxis') this.update(resetBarWidth(this.view, this.plotWidth));
    if (target === 'priceAxis') this.setAutoFit(true);
  }

  private endDrag(): void {
    this.drag = null;
    this.canvas.style.cursor = '';
  }

  private requestRender(): void {
    if (this.frameRequest) return;
    this.frameRequest = requestAnimationFrame(() => this.render());
  }

  private render(): void {
    cancelAnimationFrame(this.frameRequest);
    this.frameRequest = 0;
    const { ctx, canvas } = this;
    ctx.fillStyle = theme.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const frame = this.frame();
    if (!frame) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, frame.plotWidth, frame.plotHeight);
    ctx.clip();
    drawGrid(frame);
    drawVolumeBars(frame);
    drawWatermark(frame);
    if (frame.cells) drawCells(frame);
    else drawCandles(frame);
    ctx.restore();
    drawAxes(frame);
    drawStrip(frame);
  }

  private frame(): Frame | null {
    const { data, dpr, view } = this;
    const plotCssWidth = this.plotWidth;
    if (!data || data.bars.length === 0 || plotCssWidth <= 0) return null;
    const plotWidth = Math.round(plotCssWidth * dpr);
    const strip = Math.round(stripHeight(view.barWidth, DEFAULT_FOOTPRINT_SETTINGS) * dpr);
    const plotHeight = this.canvas.height - Math.round(TIME_AXIS_HEIGHT * dpr) - strip;
    if (plotHeight <= 0) return null;

    const [from, to] = visibleRange(view, data.bars.length, plotCssWidth);
    const range = this.priceRange();
    if (!range) return null;
    const scale: PriceScale = {
      ...range,
      top: plotHeight * TOP_PADDING,
      bottom: plotHeight * (1 - BOTTOM_PADDING),
    };

    const rowHeight =
      ((scale.bottom - scale.top) / (scale.high - scale.low)) * (data.tickMult / dpr);

    return {
      ctx: this.ctx,
      data,
      settings: DEFAULT_FOOTPRINT_SETTINGS,
      cells: cellsReadable(view.barWidth, rowHeight),
      stripHeight: strip,
      width: this.canvas.width,
      height: this.canvas.height,
      plotWidth,
      plotHeight,
      dpr,
      from,
      to,
      barWidth: view.barWidth * dpr,
      x: (index) => indexToX(view, index + 0.5, plotCssWidth) * dpr,
      scale,
      priceTicks: priceLabels(scale, 0, plotHeight, 34 * dpr),
      timeLabels: timeLabels(data.bars, from, to, view.barWidth, data.dates, 64, data.timeframe),
    };
  }
}
