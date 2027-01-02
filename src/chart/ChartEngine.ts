/**
 * Owns the canvas, the viewport and the render loop (HANDOFF §8). Not React.
 * It draws only when something changed, at most once per animation frame.
 */
import {
  DEFAULT_FOOTPRINT_SETTINGS,
  type FootprintSettings,
  type TickMultiplier,
} from '../analytics';
import { bubbleAt, type BubbleRect } from './bubbles';
import { crosshairAt } from './crosshair';
import type { ChartData } from './data';
import type { TradeOverlay } from './trades';
import {
  drawAxes,
  drawBubbles,
  drawCandles,
  drawCells,
  drawCrosshair,
  drawEvents,
  drawGrid,
  drawHighlight,
  drawNotes,
  drawOverlays,
  drawStrip,
  drawTrades,
  drawVolumeBars,
  drawWatermark,
  drawZones,
  type EventLabel,
  type Frame,
  type ShownLines,
} from './layers';
import { autoTickMult, cellsReadable, stripHeight } from './layout';
import { autoFitRange, shiftRange, stretchRange, type PriceRange } from './priceRange';
import { priceLabels, timeLabels, type PriceScale } from './scales';
import { theme } from './theme';
import {
  barAt,
  clampViewport,
  followNewest,
  keepNewest,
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
import { placeZones, type PlacedZone } from './zones';

/** CSS pixels. */
const PRICE_AXIS_WIDTH = 68;
const TIME_AXIS_HEIGHT = 28;
/** Empty share of the plot above the highest visible price and below the lowest. */
const TOP_PADDING = 0.11;
const BOTTOM_PADDING = 0.1;
/** Room under the header for the UA / EXH tags of the highest candle. CSS pixels. */
const HEADER_GAP = 16;
const WHEEL_ZOOM_SPEED = 0.0015;
const WHEEL_LINE_PX = 16;

/** A button press zooms by this factor, or scrolls this share of the plot. */
const ZOOM_STEP = 1.25;
const SCROLL_SHARE = 0.2;
/** A plot drag this far sideways stops following the newest bar. */
const FOLLOW_BREAK_PX = 4;
/** A press that moves less than this is a click. */
const CLICK_PX = 4;

/** What the chrome around the chart needs to hear about. */
export interface ChartEvents {
  /** The bar under the pointer, or null. */
  onHover?: (index: number | null) => void;
  onAutoFit?: (on: boolean) => void;
  /** With the Auto multiplier: the rows that now fit. The data should follow. */
  onTickMult?: (mult: TickMultiplier) => void;
  /** A click: on a marker, or (null) anywhere else. */
  onBubble?: (click: { key: string; x: number; y: number } | null) => void;
  /** A click on an event's name. */
  onEvent?: (id: number) => void;
}

type DragTarget = 'plot' | 'priceAxis' | 'timeAxis';
/** A place on the canvas, in CSS pixels. A mouse event is one. */
interface CanvasPoint {
  offsetX: number;
  offsetY: number;
}
const HOVER_CURSOR: Record<DragTarget, string> = {
  plot: 'crosshair',
  priceAxis: 'ns-resize',
  timeAxis: 'ew-resize',
};

export class ChartEngine {
  private readonly ctx: CanvasRenderingContext2D;
  private data: ChartData | null = null;
  private settings: Readonly<FootprintSettings> = DEFAULT_FOOTPRINT_SETTINGS;
  private showStrip = true;
  private lines: ShownLines = { ema: true, vwap: true };
  /** Worked out when first drawn, then kept until the data or settings change. */
  private zones: PlacedZone[] | null = null;
  private view: Viewport = initialViewport(0);
  private cssWidth = 0;
  private dpr = 1;
  private frameRequest = 0;
  /** Null while auto-fit is on. */
  private manualRange: PriceRange | null = null;
  private drag: {
    target: DragTarget;
    x: number;
    y: number;
    sideways: number;
    travel: number;
  } | null = null;
  /** Where the markers were last drawn, in device pixels. */
  private bubbles: BubbleRect[] = [];
  private eventLabels: EventLabel[] = [];
  private selected: string | null = null;
  /** CSS pixels the header covers at the top of the plot. */
  private headerHeight = 0;
  private trades: TradeOverlay = { marks: [], lines: [] };
  /** True while the view moves along with the newest bar (the Live button). */
  private follow = true;
  /** Where the pointer is over the canvas, so hover follows bars that move under it. */
  private pointer: CanvasPoint | null = null;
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

    // The canvas doesn't redraw by itself when a web font arrives.
    for (const weight of ['', 'bold ']) {
      void document.fonts?.load(`${weight}12px ${theme.font}`).then(() => this.requestRender());
    }

    const { signal } = this.listeners;
    canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false, signal });
    canvas.addEventListener('pointerdown', (e) => this.onPointerDown(e), { signal });
    canvas.addEventListener('pointermove', (e) => this.onPointerMove(e), { signal });
    canvas.addEventListener('pointerleave', () => this.onPointerLeave(), { signal });
    canvas.addEventListener('pointerup', (e) => this.onClick(e), { signal });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      canvas.addEventListener(type, () => this.endDrag(), { signal });
    }
    canvas.addEventListener('dblclick', (e) => this.onDoubleClick(e), { signal });
  }

  /**
   * New bars. `reset` goes back to the newest ones with auto-fit on, as for a
   * new session. Without it the view follows the newest bar unless the user has
   * panned away.
   */
  setData(data: ChartData, reset = true): void {
    const oldCount = this.data?.bars.length ?? 0;
    this.data = data;
    this.zones = null;
    if (reset) {
      this.follow = true;
      this.view = initialViewport(data.bars.length);
      this.setManualRange(null);
      this.hover(null);
    } else {
      if (this.follow) this.view = followNewest(this.view, oldCount, data.bars.length);
      this.view = clampViewport(this.view, data.bars.length, this.plotWidth);
      this.hoverAtPointer();
    }
    this.requestRender();
  }

  /** Changes what is marked, and which strip rows and indicator lines are drawn. */
  setSettings(
    settings: Readonly<FootprintSettings>,
    showStrip: boolean,
    lines: ShownLines = this.lines,
  ): void {
    this.lines = lines;
    this.settings = settings;
    this.zones = null;
    this.showStrip = showStrip;
    this.requestRender();
  }

  setTrades(trades: TradeOverlay): void {
    this.trades = trades;
    this.requestRender();
  }

  /** Auto-fit keeps prices below this much of the plot's top. */
  setHeaderHeight(height: number): void {
    if (height === this.headerHeight) return;
    this.headerHeight = height;
    this.requestRender();
  }

  /** Rings the marker whose orders are open. */
  selectBubble(key: string | null): void {
    if (key === this.selected) return;
    this.selected = key;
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
    this.follow = false;
    this.update(pan(this.view, -direction * this.plotWidth * SCROLL_SHARE));
  }

  /** The starting view: newest bars, default width, auto-fit. */
  reset(): void {
    if (this.data) this.setData(this.data);
  }

  /** Back to the newest bars. */
  goLive(): void {
    this.follow = true;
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
    this.rescale(zoomAt(this.view, factor, this.plotWidth / 2, this.plotWidth));
  }

  /** A change of bar width: while following, the newest bar stays on screen. */
  private rescale(view: Viewport): void {
    this.update(this.follow && this.data ? keepNewest(view, this.data.bars.length) : view);
  }

  private hoverAtPointer(): void {
    if (!this.pointer || !this.data) return;
    this.hover(barAt(this.view, this.pointer.offsetX, this.data.bars.length, this.plotWidth));
  }

  private onPointerLeave(): void {
    this.pointer = null;
    this.hover(null);
    this.requestRender();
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
      this.follow = false;
      this.update(pan(this.view, -e.deltaX * unit));
      return;
    }
    const x = Math.min(e.offsetX, this.plotWidth);
    const factor = Math.exp(-e.deltaY * unit * WHEEL_ZOOM_SPEED);
    this.rescale(zoomAt(this.view, factor, x, this.plotWidth));
  }

  /** CSS pixels taken by the strip. */
  private get stripCssHeight(): number {
    return this.showStrip ? stripHeight(this.view.barWidth, this.settings) : 0;
  }

  /** Height of the price plot, above the strip and the time axis. */
  private get plotCssHeight(): number {
    return this.canvas.clientHeight - TIME_AXIS_HEIGHT - this.stripCssHeight;
  }

  /** What is under the pointer. The corner between the axes counts as the plot. */
  private targetAt(e: CanvasPoint): DragTarget {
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
    return autoFitRange(this.data.bars, from, to);
  }

  private onPointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    const target = this.targetAt(e);
    this.drag = { target, x: e.clientX, y: e.clientY, sideways: 0, travel: 0 };
    this.canvas.setPointerCapture(e.pointerId);
    this.canvas.style.cursor = target === 'plot' ? 'grabbing' : HOVER_CURSOR[target];
  }

  private onPointerMove(e: PointerEvent): void {
    const { drag } = this;
    this.pointer = { offsetX: e.offsetX, offsetY: e.offsetY };
    this.hoverAtPointer();
    this.requestRender(); // the crosshair moves with the pointer
    if (!drag) {
      this.canvas.style.cursor = this.cursorAt(e);
      return;
    }
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.travel += Math.abs(dx) + Math.abs(dy);
    if (drag.target === 'timeAxis') {
      this.rescale(stretchTime(this.view, dx, this.plotWidth));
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
    drag.sideways += dx;
    if (Math.abs(drag.sideways) > FOLLOW_BREAK_PX) this.follow = false;
    // Until then, a mostly vertical drag doesn't move the bars.
    if (this.follow) this.requestRender();
    else this.update(pan(this.view, dx));
  }

  private cursorAt(point: CanvasPoint): string {
    const target = this.targetAt(point);
    if (target !== 'plot') return HOVER_CURSOR[target];
    if (point.offsetX >= this.plotWidth) return ''; // the corner beside the strip
    return this.bubbleUnder(point) || this.eventUnder(point) ? 'pointer' : HOVER_CURSOR.plot;
  }

  private bubbleUnder(e: CanvasPoint) {
    if (e.offsetY >= this.plotCssHeight) return null;
    return bubbleAt(this.bubbles, e.offsetX * this.dpr, e.offsetY * this.dpr);
  }

  private eventUnder(e: CanvasPoint) {
    const x = e.offsetX * this.dpr;
    const y = e.offsetY * this.dpr;
    return this.eventLabels.find(
      (l) => x >= l.x && x <= l.x + l.width && y >= l.y && y <= l.y + l.height,
    );
  }

  private onClick(e: PointerEvent): void {
    const { drag } = this;
    if (!drag || drag.target !== 'plot' || drag.travel >= CLICK_PX) return;
    const event = this.eventUnder(e);
    if (event) this.events.onEvent?.(event.id);
    const bubble = this.bubbleUnder(e);
    this.events.onBubble?.(bubble && { key: bubble.key, x: e.offsetX, y: e.offsetY });
  }

  private onDoubleClick(e: MouseEvent): void {
    const target = this.targetAt(e);
    if (target === 'timeAxis') this.rescale(resetBarWidth(this.view, this.plotWidth));
    if (target === 'priceAxis') this.setAutoFit(true);
  }

  private endDrag(): void {
    this.drag = null;
    this.canvas.style.cursor = this.pointer ? this.cursorAt(this.pointer) : '';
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
    this.bubbles = [];
    this.eventLabels = [];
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
    this.zones ??= placeZones(frame.data, frame.settings);
    drawZones(frame, this.zones);
    drawOverlays(frame, this.lines);
    this.bubbles = drawBubbles(frame, frame.data.markerLayout, this.selected);
    drawTrades(frame, this.trades);
    drawHighlight(frame);
    this.eventLabels = drawEvents(frame);
    drawNotes(frame);
    ctx.restore();
    drawAxes(frame);
    drawStrip(frame);
    this.drawPointer(frame);
  }

  /** The crosshair, over everything else. */
  private drawPointer(frame: Frame): void {
    if (!this.pointer) return;
    const crosshair = crosshairAt(
      { x: this.pointer.offsetX * frame.dpr, y: this.pointer.offsetY * frame.dpr },
      frame,
      barAt(this.view, this.pointer.offsetX, frame.data.bars.length, this.plotWidth),
    );
    if (crosshair) drawCrosshair(frame, crosshair);
  }

  private frame(): Frame | null {
    const { data, dpr, view } = this;
    const plotCssWidth = this.plotWidth;
    if (!data || data.bars.length === 0 || plotCssWidth <= 0) return null;
    const plotWidth = Math.round(plotCssWidth * dpr);
    const strip = Math.round(this.stripCssHeight * dpr);
    const plotHeight = this.canvas.height - Math.round(TIME_AXIS_HEIGHT * dpr) - strip;
    if (plotHeight <= 0) return null;

    const [from, to] = visibleRange(view, data.bars.length, plotCssWidth);
    const range = this.priceRange();
    if (!range) return null;
    const scale: PriceScale = {
      ...range,
      // Never more than a third, however small the window.
      top: Math.max(
        plotHeight * TOP_PADDING,
        Math.min(plotHeight / 3, (this.headerHeight + HEADER_GAP) * dpr),
      ),
      bottom: plotHeight * (1 - BOTTOM_PADDING),
    };

    const rowHeight =
      ((scale.bottom - scale.top) / (scale.high - scale.low)) * (data.tickMult / dpr);

    if (this.settings.tickMultiplier === 'auto') {
      const mult = autoTickMult(rowHeight / data.tickMult, data.tickMult);
      if (mult !== data.tickMult) this.events.onTickMult?.(mult);
    }

    return {
      ctx: this.ctx,
      data,
      settings: this.settings,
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
