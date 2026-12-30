/**
 * Owns the canvas, the viewport and the render loop (HANDOFF §8). Not React.
 * It draws only when something changed, at most once per animation frame.
 */
import type { ChartData } from './data';
import { drawAxes, drawCandles, drawGrid, drawVolumeBars, type Frame } from './layers';
import { priceLabels, timeLabels, type PriceScale } from './scales';
import { theme } from './theme';
import {
  clampViewport,
  indexToX,
  initialViewport,
  pan,
  visibleRange,
  zoomAt,
  type Viewport,
} from './viewport';

/** CSS pixels. */
const PRICE_AXIS_WIDTH = 68;
const TIME_AXIS_HEIGHT = 28;
/** Empty share of the plot above the highest visible price and below the lowest. */
const TOP_PADDING = 0.06;
const BOTTOM_PADDING = 0.2;
const WHEEL_ZOOM_SPEED = 0.0015;
const WHEEL_LINE_PX = 16;

export class ChartEngine {
  private readonly ctx: CanvasRenderingContext2D;
  private data: ChartData | null = null;
  private view: Viewport = initialViewport(0);
  private cssWidth = 0;
  private dpr = 1;
  private frameRequest = 0;
  private dragX: number | null = null;
  private readonly observer: ResizeObserver;
  private readonly listeners = new AbortController();

  constructor(private readonly canvas: HTMLCanvasElement) {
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
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      canvas.addEventListener(type, () => this.endDrag(), { signal });
    }
  }

  /** New bars. `reset` goes back to the newest ones, as for a new session. */
  setData(data: ChartData, reset = true): void {
    this.data = data;
    if (reset) this.view = initialViewport(data.bars.length);
    this.requestRender();
  }

  destroy(): void {
    this.listeners.abort();
    this.observer.disconnect();
    cancelAnimationFrame(this.frameRequest);
    this.frameRequest = 0;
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

  private onPointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    this.dragX = e.clientX;
    this.canvas.setPointerCapture(e.pointerId);
    this.canvas.style.cursor = 'grabbing';
  }

  private onPointerMove(e: PointerEvent): void {
    if (this.dragX === null) return;
    this.update(pan(this.view, e.clientX - this.dragX));
    this.dragX = e.clientX;
  }

  private endDrag(): void {
    this.dragX = null;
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
    drawCandles(frame);
    ctx.restore();
    drawAxes(frame);
  }

  private frame(): Frame | null {
    const { data, dpr, view } = this;
    const plotCssWidth = this.plotWidth;
    if (!data || data.bars.length === 0 || plotCssWidth <= 0) return null;
    const plotWidth = Math.round(plotCssWidth * dpr);
    const plotHeight = this.canvas.height - Math.round(TIME_AXIS_HEIGHT * dpr);
    if (plotHeight <= 0) return null;

    // Auto price range: fit the visible bars.
    const [from, to] = visibleRange(view, data.bars.length, plotCssWidth);
    let low = Infinity;
    let high = -Infinity;
    for (let i = from; i < to; i++) {
      const bar = data.bars[i];
      if (!bar) continue;
      low = Math.min(low, bar.low);
      high = Math.max(high, bar.high);
    }
    if (low > high) return null;
    const scale: PriceScale = {
      low,
      high: Math.max(high, low + 1),
      top: plotHeight * TOP_PADDING,
      bottom: plotHeight * (1 - BOTTOM_PADDING),
    };

    return {
      ctx: this.ctx,
      data,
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
      timeLabels: timeLabels(data.bars, from, to, view.barWidth, data.dates, 64),
    };
  }
}
