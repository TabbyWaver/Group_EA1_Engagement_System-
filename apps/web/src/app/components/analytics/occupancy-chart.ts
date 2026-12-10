import { Component, computed, input, linkedSignal, signal } from '@angular/core';
import { AnalyticsRoom } from './analytics.models';
import { getOccupancyHistory } from './analytics.utils';

type TimeWindow = { start: number; end: number };
type PlotPoint = { x: number; y: number; timestamp: number; population: number; label: string };
let nextChartId = 0;

@Component({
  selector: 'app-occupancy-chart',
  standalone: true,
  host: { '(document:keydown.escape)': 'closeExpanded()' },
  template: `
    @if (expanded()) {
      <div class="chart-backdrop" aria-hidden="true" (click)="closeExpanded()"></div>
    }
    <section class="chart-card" [class.expanded]="expanded()"
             [attr.role]="expanded() ? 'dialog' : null"
             [attr.aria-modal]="expanded() ? 'true' : null"
             [attr.aria-label]="expanded() ? 'Expanded occupancy chart for ' + room().name : null">
      <header class="chart-header">
        <div>
          <h2>Occupancy Over Time</h2>
          <p>{{ room().name }}</p>
        </div>
        <div class="chart-header-actions">
          <span class="chart-badge">Occupancy</span>
          <button type="button" class="expand-button" (click)="toggleExpanded()"
                  [attr.aria-label]="expanded() ? 'Close expanded chart' : 'Expand occupancy chart'"
                  [attr.title]="expanded() ? 'Close expanded chart' : 'Expand chart'">
            {{ expanded() ? '✕ Close' : '⛶ Expand' }}
          </button>
        </div>
      </header>

      @if (history().length > 0) {
        <div class="zoom-toolbar" aria-label="Chart time controls">
          <div class="zoom-actions">
            <button type="button" (click)="zoomIn()" [disabled]="!canZoomIn()" aria-label="Zoom in" title="Zoom in">+</button>
            <button type="button" (click)="zoomOut()" [disabled]="!canZoomOut()" aria-label="Zoom out" title="Zoom out">−</button>
            <button type="button" (click)="resetZoom()" [disabled]="!canZoomOut()" title="Show the full timeline">Show all</button>
          </div>
          <span class="time-range">{{ formatRange(view().start) }} – {{ formatRange(view().end) }}</span>
        </div>
        <p class="zoom-hint">Drag the chart to move through time · Scroll over the chart to zoom</p>

        <div class="chart-container">
          <svg viewBox="0 0 700 310" role="img" [attr.aria-label]="'Zoomable occupancy history for ' + room().name">
            <defs>
              <clipPath [attr.id]="plotClipId">
                <rect x="70" y="35" width="600" height="200" />
              </clipPath>
            </defs>

            @for (tick of yTicks(); track tick.value) {
              <line x1="70" [attr.y1]="tick.y" x2="670" [attr.y2]="tick.y"
                    stroke="#94a3b8" stroke-opacity="0.2" />
              <text x="58" [attr.y]="tick.y + 4" text-anchor="end" class="axis-label">{{ tick.value }}</text>
            }

            @for (tick of xTicks(); track $index) {
              <text [attr.x]="tick.x" y="263" text-anchor="middle" class="axis-label">{{ tick.label }}</text>
            }

            <text x="70" y="18" class="axis-title">Occupancy (people)</text>
            <text x="370" y="297" text-anchor="middle" class="axis-title">Time</text>

            @if (capacityY() !== null) {
              <line x1="70" [attr.y1]="capacityY()" x2="670" [attr.y2]="capacityY()"
                    stroke="#f59e0b" stroke-width="1.5" stroke-dasharray="6 5" />
              <text x="665" [attr.y]="capacityY()! - 7" text-anchor="end" class="capacity-label">
                Capacity: {{ room().max_occupancy }}
              </text>
            }

            <polyline [attr.points]="chartPoints()" [attr.clip-path]="'url(#' + plotClipId + ')'"
                      fill="none" stroke="#5DFF00" stroke-width="3"
                      stroke-linecap="round" stroke-linejoin="round" pointer-events="none" />

            <!-- Transparent interaction layer: clicking and dragging pans the time window. -->
            <rect x="70" y="35" width="600" height="200" fill="transparent" class="interaction-layer"
                  (pointerdown)="onPointerDown($event)"
                  (pointermove)="onPointerMove($event)"
                  (pointerup)="onPointerUp($event)"
                  (pointercancel)="onPointerUp($event)"
                  (pointerleave)="onPointerLeave()"
                  (wheel)="onWheel($event)" />

            @if (hoveredPoint(); as point) {
              <line [attr.x1]="point.x" y1="35" [attr.x2]="point.x" y2="235"
                    stroke="#cbd5e1" stroke-opacity="0.55" stroke-dasharray="4 4" pointer-events="none" />
              <circle [attr.cx]="point.x" [attr.cy]="point.y" r="7" fill="#5DFF00"
                      stroke="#ffffff" stroke-width="2" pointer-events="none" />
              <g pointer-events="none">
                <rect [attr.x]="tooltipX()" [attr.y]="tooltipY()" width="176" height="57" rx="8"
                      fill="#102b35" stroke="#64748b" />
                <text [attr.x]="tooltipX() + 12" [attr.y]="tooltipY() + 22" fill="#cbd5e1" font-size="12">
                  {{ point.label }}
                </text>
                <text [attr.x]="tooltipX() + 12" [attr.y]="tooltipY() + 43" fill="#ffffff"
                      font-size="15" font-weight="bold">{{ point.population }} people</text>
              </g>
            }
          </svg>
        </div>

        @if (expanded()) {
          <div class="expanded-stats" aria-label="Room occupancy summary">
            <div><span>Peak recorded</span><strong>{{ peakReading()?.population ?? '—' }} people</strong>
              @if (peakReading(); as peak) { <small>{{ formatRange(peak.timestamp) }}</small> }
            </div>
            <div><span>Average recorded</span><strong>{{ averagePopulation() }} people</strong></div>
            <div><span>Readings</span><strong>{{ history().length }}</strong></div>
            <div><span>Room capacity</span><strong>{{ room().max_occupancy }} people</strong></div>
          </div>
        }
        <div class="chart-legend">
          <span><i class="dot"></i> Recorded occupancy</span>
          <span><i class="dash"></i> Room capacity</span>
        </div>

        <div class="chart-footer">
          <span>Latest recorded: <strong>{{ latestPopulation() }}</strong> people</span>
          <span>Capacity: <strong>{{ room().max_occupancy }}</strong></span>
        </div>
      } @else {
        <p class="empty">No occupancy readings available.</p>
      }
    </section>
  `,
  styles: [`
    .chart-backdrop {
      position: fixed; inset: 0; z-index: 1000;
      background: rgba(3, 12, 22, 0.78);
    }
    .chart-card.expanded {
      position: fixed; z-index: 1001;
      inset: 3vh 3vw;
      overflow-y: auto;
      margin: 0;
      padding: clamp(16px, 2.5vw, 32px);
      background: #11202b;
      box-shadow: 0 20px 80px #0009;
    }
    .chart-card.expanded .chart-container {
      max-width: 1400px;
      margin-inline: auto;
    }
    .chart-card.expanded svg { max-height: 65vh; }
    .chart-header-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
    .expand-button {
      border: 1px solid #64748b80; border-radius: 7px;
      padding: 6px 10px; background: #ffffff0e;
      color: inherit; cursor: pointer; font: inherit; font-size: 12px;
    }
    .expand-button:hover { border-color: #5DFF00; }
    .expand-button:focus-visible { outline: 2px solid #5DFF00; outline-offset: 2px; }
    .expanded-stats {
      display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px; margin: 12px 0 18px;
    }
    .expanded-stats > div {
      display: flex; flex-direction: column; gap: 5px;
      padding: 12px; border: 1px solid #64748b55;
      border-radius: 10px; background: #ffffff08;
    }
    .expanded-stats span, .expanded-stats small { font-size: 12px; color: #cbd5e1; }
    .expanded-stats strong { font-size: 17px; }
    @media (max-width: 700px) {
      .chart-card.expanded { inset: 1vh 1vw; }
      .expanded-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    .chart-card {
      min-width: 0;
      padding: 18px;
      border: 1px solid #64748b55;
      border-radius: 14px;
      margin-top: 16px;
      background: rgba(255,255,255,0.015);
    }
    .chart-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
    h2 { margin: 0 0 6px; font-size: 20px; }
    .chart-header p { margin: 0; opacity: 0.7; }
    .chart-badge { padding: 5px 10px; background: #5dff001c; color: #5DFF00; border-radius: 20px; font-size: 12px; }
    .zoom-toolbar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; margin-top: 14px; }
    .zoom-actions { display: flex; gap: 6px; }
    .zoom-actions button {
      min-width: 34px; min-height: 32px; padding: 4px 9px;
      border: 1px solid #64748b80; border-radius: 7px;
      background: #ffffff0e; color: inherit; font: inherit;
      cursor: pointer;
    }
    .zoom-actions button:hover:not(:disabled) { border-color: #5DFF00; }
    .zoom-actions button:focus-visible { outline: 2px solid #5DFF00; outline-offset: 2px; }
    .zoom-actions button:disabled { opacity: 0.35; cursor: not-allowed; }
    .time-range { color: #cbd5e1; font-size: 12px; }
    .zoom-hint { font-size: 11px; color: #aab9c9; margin: 8px 0 0; }
    .chart-container { width: 100%; margin-top: 8px; }
    svg { display: block; width: 100%; height: auto; }
    .interaction-layer { cursor: grab; touch-action: none; }
    .interaction-layer:active { cursor: grabbing; }
    .axis-label { fill: #aab9c9; font-size: 12px; }
    .axis-title { fill: #e2e8f0; font-size: 12px; font-weight: 500; }
    .capacity-label { fill: #f59e0b; font-size: 11px; }
    .chart-legend { display: flex; flex-wrap: wrap; gap: 20px; font-size: 12px; color: #cbd5e1; margin: 6px 0 16px; }
    .chart-legend span { display: flex; align-items: center; gap: 7px; }
    .dot { width: 9px; height: 9px; border-radius: 50%; background: #5DFF00; }
    .dash { width: 20px; border-top: 2px dashed #f59e0b; }
    .chart-footer { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 12px; font-size: 14px; }
    .empty { padding: 30px 0; opacity: 0.65; }
  `]
})
export class OccupancyChart {
  readonly expanded = signal(false);

  toggleExpanded(): void {
    this.expanded.update(value => !value);
  }

  closeExpanded(): void {
    this.expanded.set(false);
  }

  // An Angular host listener lets Escape close the overlay without creating
  // document-level listeners that persist after this component is destroyed.
  room = input.required<AnalyticsRoom>();
  readonly plotClipId = `occupancy-plot-${++nextChartId}`;
  readonly history = computed(() => getOccupancyHistory(this.room()));
  readonly peakReading = computed(() => {
    const readings = this.history();
    return readings.length
      ? readings.reduce((max, reading) => reading.population > max.population ? reading : max)
      : null;
  });
  readonly averagePopulation = computed(() => {
    const readings = this.history();
    return readings.length
      ? Math.round(readings.reduce((sum, reading) => sum + reading.population, 0) / readings.length)
      : 0;
  });
  readonly hoveredTimestamp = signal<number | null>(null);

  private readonly limits = computed(() => {
    const data = this.history();
    return data.length ? { start: data[0].timestamp, end: data[data.length - 1].timestamp } : { start: 0, end: 0 };
  });

  // Reset the window automatically when the user selects another room.
  readonly view = linkedSignal<TimeWindow>(() => {
    const { start, end } = this.limits();
    const span = end - start;
    if (span <= 0) return { start, end };
    const width = Math.min(span, Math.max(2 * 60 * 60_000, span * 0.25));
    // Begin with a readable window around the busiest reading.
    const data = this.history();
    let peak = data[0];
    for (const reading of data) if (reading.population > peak.population) peak = reading;
    const left = this.clamp(peak.timestamp - width / 2, start, end - width);
    return { start: left, end: left + width };
  });

  readonly minDuration = computed(() => {
    const span = this.limits().end - this.limits().start;
    return Math.min(span, Math.max(60_000, span / 100));
  });
  readonly canZoomIn = computed(() => (this.view().end - this.view().start) > this.minDuration() + 1);
  readonly canZoomOut = computed(() => (this.view().end - this.view().start) < (this.limits().end - this.limits().start) - 1);

  readonly maxPopulation = computed(() => {
    const largest = Math.max(1, Number(this.room().max_occupancy) || 0, ...this.history().map(p => p.population));
    return Math.ceil(largest / 4) * 4;
  });

  readonly coordinates = computed<PlotPoint[]>(() => {
    const readings = this.history();
    const { start, end } = this.view();
    if (!readings.length) return [];
    const span = Math.max(1, end - start);
    // Keep one reading outside each edge so the line continues to the boundary.
    let first = readings.findIndex(r => r.timestamp >= start);
    if (first < 0) first = readings.length;
    let last = first;
    while (last < readings.length && readings[last].timestamp <= end) last++;
    const from = Math.max(0, first - 1);
    const to = Math.min(readings.length, last + 1);
    return readings.slice(from, to).map(r => ({
      x: 70 + (r.timestamp - start) / span * 600,
      y: 235 - r.population / this.maxPopulation() * 200,
      timestamp: r.timestamp,
      population: r.population,
      label: new Date(r.timestamp).toLocaleString([], {
        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
      })
    }));
  });

  readonly chartPoints = computed(() => this.coordinates().map(p => `${p.x},${p.y}`).join(' '));
  readonly yTicks = computed(() => Array.from({ length: 5 }, (_, i) => ({
    value: (this.maxPopulation() / 4) * i,
    y: 235 - i * 50
  })));
  readonly xTicks = computed(() => {
    const { start, end } = this.view();
    return Array.from({ length: 5 }, (_, i) => ({
      x: 70 + i * 150,
      label: this.formatTime(start + (end - start) * i / 4)
    }));
  });
  readonly capacityY = computed(() => {
    const capacity = Number(this.room().max_occupancy);
    return Number.isFinite(capacity) && capacity > 0
      ? 235 - capacity / this.maxPopulation() * 200 : null;
  });
  readonly hoveredPoint = computed(() => this.coordinates().find(p =>
    p.timestamp === this.hoveredTimestamp() && p.x >= 70 && p.x <= 670) ?? null);
  readonly tooltipX = computed(() => {
    const point = this.hoveredPoint();
    return point ? this.clamp(point.x + 12, 70, 514) : 70;
  });
  readonly tooltipY = computed(() => {
    const point = this.hoveredPoint();
    return !point ? 50 : point.y < 110 ? point.y + 12 : point.y - 69;
  });
  readonly latestPopulation = computed(() => this.history().at(-1)?.population ?? 0);

  private drag: { pointerId: number; clientX: number; start: number; end: number; moved: boolean } | null = null;

  zoomIn(): void { this.zoomBy(0.5); }
  zoomOut(): void { this.zoomBy(2); }
  resetZoom(): void {
    this.hoveredTimestamp.set(null);
    this.view.set({ ...this.limits() });
  }

  private zoomBy(factor: number, anchorFraction = 0.5): void {
    const bounds = this.limits();
    const total = bounds.end - bounds.start;
    if (total <= 0) return;
    const old = this.view();
    const oldWidth = old.end - old.start;
    const newWidth = this.clamp(oldWidth * factor, this.minDuration(), total);
    const anchor = old.start + oldWidth * anchorFraction;
    const nextStart = this.clamp(anchor - newWidth * anchorFraction, bounds.start, bounds.end - newWidth);
    this.hoveredTimestamp.set(null);
    this.view.set({ start: nextStart, end: nextStart + newWidth });
  }

  onWheel(event: WheelEvent): void {
    if (event.cancelable) event.preventDefault();
    const target = event.currentTarget as SVGRectElement;
    const area = target.getBoundingClientRect();
    const anchor = area.width ? this.clamp((event.clientX - area.left) / area.width, 0, 1) : 0.5;
    this.zoomBy(event.deltaY < 0 ? 0.8 : 1.25, anchor);
  }

  onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    const { start, end } = this.view();
    this.drag = { pointerId: event.pointerId, clientX: event.clientX, start, end, moved: false };
    (event.currentTarget as SVGRectElement).setPointerCapture(event.pointerId);
  }

  onPointerMove(event: PointerEvent): void {
    const target = event.currentTarget as SVGRectElement;
    const rect = target.getBoundingClientRect();
    if (!rect.width) return;
    if (this.drag && this.drag.pointerId === event.pointerId) {
      const dx = event.clientX - this.drag.clientX;
      if (Math.abs(dx) > 3) this.drag.moved = true;
      if (this.drag.moved) {
        const width = this.drag.end - this.drag.start;
        const bounds = this.limits();
        const nextStart = this.clamp(this.drag.start - dx / rect.width * width, bounds.start, bounds.end - width);
        this.view.set({ start: nextStart, end: nextStart + width });
        this.hoveredTimestamp.set(null);
        return;
      }
    }
    const x = 70 + this.clamp((event.clientX - rect.left) / rect.width, 0, 1) * 600;
    let closest: PlotPoint | null = null;
    let smallestDistance = Infinity;
    for (const point of this.coordinates()) {
      if (point.x < 70 || point.x > 670) continue;
      const distance = Math.abs(point.x - x);
      if (distance < smallestDistance) { smallestDistance = distance; closest = point; }
    }
    this.hoveredTimestamp.set(closest?.timestamp ?? null);
  }

  onPointerUp(event: PointerEvent): void {
    const target = event.currentTarget as SVGRectElement;
    if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
    this.drag = null;
  }
  onPointerLeave(): void { if (!this.drag) this.hoveredTimestamp.set(null); }

  formatRange(timestamp: number): string {
    return new Date(timestamp).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
  private formatTime(timestamp: number): string {
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  private clamp(value: number, low: number, high: number): number { return Math.min(high, Math.max(low, value)); }
}
