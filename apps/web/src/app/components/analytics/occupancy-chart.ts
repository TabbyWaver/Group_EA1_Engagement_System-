import { Component, ElementRef, computed, input, linkedSignal, signal, viewChild } from '@angular/core';
import { AnalyticsRoom } from './analytics.models';
import { getOccupancyHistory } from './analytics.utils';

type TimeWindow = { start: number; end: number };
type PlotPoint = { x: number; y: number; timestamp: number; population: number };
let nextChartId = 0;

@Component({
  selector: 'app-occupancy-chart',
  standalone: true,
  host: { '(document:keydown.escape)': 'closeExpanded()' },
  template: `
    @if (expanded()) {
      <div class="chart-backdrop" aria-hidden="true" (click)="closeExpanded()"></div>
    }
    <section #chartDialog class="chart-card" [class.expanded]="expanded()"
             [attr.role]="expanded() ? 'dialog' : null"
             [attr.aria-modal]="expanded() ? 'true' : null"
             [attr.aria-label]="expanded() ? 'Expanded occupancy chart for ' + room().name : null"
             (keydown)="onDialogKeydown($event)">
      <header class="chart-header">
        <div>
          <h2>Occupancy Over Time</h2>
          <p>{{ room().name }}</p>
        </div>
        <div class="chart-header-actions">
          <span class="chart-badge">Occupancy</span>
          <button #expandButton type="button" class="expand-button" (click)="toggleExpanded()"
                  [attr.aria-label]="expanded() ? 'Close expanded chart' : 'Expand occupancy chart'"
                  [attr.title]="expanded() ? 'Close expanded chart' : 'Expand chart'">
            {{ expanded() ? '✕ Close' : '⛶ Expand' }}
          </button>
        </div>
      </header>

      @if (history().length > 0) {
        <div class="zoom-toolbar" aria-label="Chart time controls">
          <div class="zoom-actions">
            <button type="button" (click)="panLeft()" [disabled]="!canPanLeft()" aria-label="Pan left" title="Pan earlier">◀</button>
            <button type="button" (click)="panRight()" [disabled]="!canPanRight()" aria-label="Pan right" title="Pan later">▶</button>
            <button type="button" (click)="zoomIn()" [disabled]="!canZoomIn()" aria-label="Zoom in" title="Zoom in">+</button>
            <button type="button" (click)="zoomOut()" [disabled]="!canZoomOut()" aria-label="Zoom out" title="Zoom out">−</button>
            <button type="button" (click)="resetZoom()" [disabled]="!canZoomOut()" title="Show the full timeline">Show all</button>
          </div>
          <span class="time-range">{{ formatRange(view().start) }} – {{ formatRange(view().end) }}</span>
        </div>
        <p class="zoom-hint">Drag to pan · Scroll to zoom · Focus chart and use ←/→ to inspect readings (Shift+←/→ to pan)</p>

        <div class="chart-container" tabindex="0" role="group"
             [attr.aria-label]="'Interactive occupancy chart for ' + room().name + '. Use Left and Right arrow keys to inspect readings.'"
             (keydown)="onChartKeydown($event)">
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

            @if (coordinates().length === 1) {
              <circle class="single-point-marker"
                      [attr.cx]="coordinates()[0].x" [attr.cy]="coordinates()[0].y"
                      r="5" fill="#5DFF00" stroke="#ffffff" stroke-width="2" pointer-events="none" />
            }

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
                  {{ hoveredPointLabel() }}
                </text>
                <text [attr.x]="tooltipX() + 12" [attr.y]="tooltipY() + 43" fill="#ffffff"
                      font-size="15" font-weight="bold">{{ point.population }} people</text>
              </g>
            }
          </svg>
        </div>
        <p class="chart-reading-status" aria-live="polite">
          @if (hoveredPoint(); as point) {
            Inspected reading: {{ hoveredPointLabel() }} — <strong>{{ point.population }} people</strong>
          } @else {
            Hover or focus the chart and press ←/→ to inspect individual readings.
          }
        </p>

        @if (expanded()) {
          <div class="expanded-stats" aria-label="Room occupancy summary">
            <div><span>Peak (full event)</span><strong>{{ peakReading()?.population ?? '—' }} people</strong>
              @if (peakReading(); as peak) { <small>{{ formatRange(peak.timestamp) }}</small> }
            </div>
            <div><span>Average (full event)</span><strong>{{ averagePopulation() }} people</strong></div>
            <div><span>Readings (full event)</span><strong>{{ history().length }}</strong></div>
            <div><span>Room capacity</span><strong>{{ room().max_occupancy }} people</strong></div>
            @if (canZoomOut()) {
              <div class="visible-range-summary">
                <span>Visible range ({{ formatRange(view().start) }} – {{ formatRange(view().end) }})</span>
                @if (visiblePeakReading(); as vPeak) {
                  <small>
                    Peak: <strong>{{ vPeak.population }} people</strong> ·
                    Average: <strong>{{ visibleAveragePopulation() }} people</strong> ·
                    Readings: <strong>{{ visibleHistory().length }}</strong>
                  </small>
                } @else {
                  <small>No readings in visible range</small>
                }
              </div>
            }
          </div>
        }
        <div class="chart-legend">
          <span><i class="dot"></i> Recorded occupancy</span>
          <span><i class="dash"></i> Room capacity</span>
        </div>

        <div class="chart-footer">
          <span>Latest recorded: <strong>{{ latestPopulation() }}</strong> people (full event)</span>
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
    .expanded-stats .visible-range-summary { grid-column: 1 / -1; }
    .expanded-stats .visible-range-summary strong { font-size: 13px; color: #ffffff; }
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
    .chart-container { width: 100%; margin-top: 8px; border-radius: 8px; }
    .chart-container:focus-visible { outline: 2px solid #5DFF00; outline-offset: 2px; }
    .chart-reading-status { font-size: 12px; color: #cbd5e1; margin: 6px 0 0; min-height: 1.4em; }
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
  private chartDialog = viewChild<ElementRef<HTMLElement>>('chartDialog');
  private expandButton = viewChild<ElementRef<HTMLButtonElement>>('expandButton');
  private previouslyFocused: HTMLElement | null = null;
  readonly expanded = signal(false);

  toggleExpanded(): void {
    if (this.expanded()) {
      this.closeExpanded();
      return;
    }
    this.previouslyFocused = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    this.expanded.set(true);
    queueMicrotask(() => {
      this.expandButton()?.nativeElement.focus();
    });
  }

  closeExpanded(): void {
    if (!this.expanded()) return;
    this.expanded.set(false);
    const restoreTarget = this.previouslyFocused ?? this.expandButton()?.nativeElement ?? null;
    this.previouslyFocused = null;
    queueMicrotask(() => restoreTarget?.focus());
  }

  onDialogKeydown(event: KeyboardEvent): void {
    if (!this.expanded() || event.key !== 'Tab') return;
    const container = this.chartDialog()?.nativeElement;
    if (!container) return;
    const focusables = Array.from(
      container.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
      )
    ).filter(el => el.tabIndex >= 0);
    if (focusables.length === 0) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;

    if (event.shiftKey) {
      if (!active || active === first || !container.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !container.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  }

  // An Angular host listener lets Escape close the overlay without creating
  // document-level listeners that persist after this component is destroyed.
  room = input.required<AnalyticsRoom>();
  eventStart = input<string | null | undefined>(null);
  eventEnd = input<string | null | undefined>(null);
  readonly plotClipId = `occupancy-plot-${++nextChartId}`;
  readonly allHistory = computed(() => getOccupancyHistory(this.room()));
  private readonly eventBounds = computed<TimeWindow | null>(() => {
    const startRaw = this.eventStart();
    const endRaw = this.eventEnd();
    if (!startRaw || !endRaw) return null;
    const start = Date.parse(startRaw);
    const end = Date.parse(endRaw);
    return Number.isFinite(start) && Number.isFinite(end) && start < end
      ? { start, end }
      : null;
  });
  readonly history = computed(() => {
    const all = this.allHistory();
    const bounds = this.eventBounds();
    if (!bounds) return all;
    return all.filter(point => point.timestamp >= bounds.start && point.timestamp <= bounds.end);
  });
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
    const bounds = this.eventBounds();
    if (bounds) return bounds;
    const data = this.allHistory();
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
    if (!data.length) return { start, end };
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
  readonly canPanLeft = computed(() => this.view().start > this.limits().start + 1);
  readonly canPanRight = computed(() => this.view().end < this.limits().end - 1);

  readonly visibleHistory = computed(() => {
    const { start, end } = this.view();
    return this.history().filter(point => point.timestamp >= start && point.timestamp <= end);
  });
  readonly visiblePeakReading = computed(() => {
    const readings = this.visibleHistory();
    if (!readings.length) return null;
    let peak = readings[0];
    for (let i = 1; i < readings.length; i++) {
      if (readings[i].population > peak.population) peak = readings[i];
    }
    return peak;
  });
  readonly visibleAveragePopulation = computed(() => {
    const readings = this.visibleHistory();
    if (!readings.length) return 0;
    let sum = 0;
    for (const reading of readings) sum += reading.population;
    return Math.round(sum / readings.length);
  });

  readonly maxPopulation = computed(() => {
    let largest = Math.max(1, Number(this.room().max_occupancy) || 0);
    for (const point of this.history()) {
      if (point.population > largest) largest = point.population;
    }
    return Math.ceil(largest / 4) * 4;
  });

  readonly coordinates = computed<PlotPoint[]>(() => {
    const readings = this.allHistory();
    const { start, end } = this.view();
    if (!readings.length) return [];
    const span = end - start;
    const maxPop = this.maxPopulation();
    if (span <= 0) {
      const point = readings[0];
      return [{
        x: 370,
        y: 235 - point.population / maxPop * 200,
        timestamp: point.timestamp,
        population: point.population,
      }];
    }
    // Binary search for the visible window, keeping one reading outside each edge
    // so the step-hold continues cleanly across boundaries.
    let lo = 0, hi = readings.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (readings[mid].timestamp < start) lo = mid + 1;
      else hi = mid;
    }
    const first = lo;
    lo = first;
    hi = readings.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (readings[mid].timestamp <= end) lo = mid + 1;
      else hi = mid;
    }
    const last = lo;
    const from = Math.max(0, first - 1);
    const to = Math.min(readings.length, last + 1);
    const out: PlotPoint[] = new Array(to - from);
    for (let i = from; i < to; i++) {
      const r = readings[i];
      out[i - from] = {
        x: 70 + (r.timestamp - start) / span * 600,
        y: 235 - r.population / maxPop * 200,
        timestamp: r.timestamp,
        population: r.population,
      };
    }
    return out;
  });

  readonly chartPoints = computed(() => {
    const coords = this.coordinates();
    if (!coords.length) return '';
    if (coords.length === 1) return `${coords[0].x},${coords[0].y}`;
    const pts: string[] = [];
    if (coords.length <= 1200) {
      for (let i = 0; i < coords.length; i++) {
        const p = coords[i];
        if (i > 0) {
          // Hold the previous recorded population horizontally until the next snapshot.
          pts.push(`${p.x},${coords[i - 1].y}`);
        }
        pts.push(`${p.x},${p.y}`);
      }
    } else {
      // Bucket dense histories by horizontal pixel column while preserving
      // step-hold continuity and vertical min/max excursions.
      let bucketCol = Math.floor(coords[0].x);
      let prevY = coords[0].y;
      let firstX = coords[0].x;
      let minY = coords[0].y;
      let maxY = coords[0].y;
      let lastX = coords[0].x;
      let lastY = coords[0].y;
      pts.push(`${firstX},${prevY}`);

      const flushBucket = () => {
        if (minY !== prevY) pts.push(`${firstX},${minY}`);
        if (maxY !== minY) pts.push(`${firstX},${maxY}`);
        if (lastY !== maxY) pts.push(`${lastX},${lastY}`);
        prevY = lastY;
      };

      for (let i = 1; i < coords.length; i++) {
        const p = coords[i];
        const col = Math.floor(p.x);
        if (col === bucketCol) {
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
          lastX = p.x;
          lastY = p.y;
        } else {
          flushBucket();
          pts.push(`${p.x},${prevY}`);
          bucketCol = col;
          firstX = p.x;
          minY = p.y;
          maxY = p.y;
          lastX = p.x;
          lastY = p.y;
        }
      }
      flushBucket();
    }
    const last = coords[coords.length - 1];
    if (last.x < 670) {
      pts.push(`670,${last.y}`);
    }
    return pts.join(' ');
  });
  readonly yTicks = computed(() => Array.from({ length: 5 }, (_, i) => ({
    value: (this.maxPopulation() / 4) * i,
    y: 235 - i * 50
  })));
  readonly xTicks = computed(() => {
    const { start, end } = this.view();
    if (end <= start) {
      return [{ x: 370, label: this.formatTime(start) }];
    }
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
  readonly hoveredPoint = computed(() => {
    const target = this.hoveredTimestamp();
    if (target === null) return null;
    const coords = this.coordinates();
    let lo = 0, hi = coords.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const p = coords[mid];
      if (p.timestamp === target) return p.x >= 70 && p.x <= 670 ? p : null;
      if (p.timestamp < target) lo = mid + 1;
      else hi = mid - 1;
    }
    return null;
  });
  readonly hoveredPointLabel = computed(() => {
    const point = this.hoveredPoint();
    return point ? this.formatRange(point.timestamp) : '';
  });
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
  panLeft(): void { this.panBy(-0.2); }
  panRight(): void { this.panBy(0.2); }
  resetZoom(): void {
    this.hoveredTimestamp.set(null);
    this.view.set({ ...this.limits() });
  }

  private panBy(fraction: number): void {
    const bounds = this.limits();
    const current = this.view();
    const width = current.end - current.start;
    if (width <= 0 || bounds.end <= bounds.start) return;
    const nextStart = this.clamp(current.start + width * fraction, bounds.start, bounds.end - width);
    this.hoveredTimestamp.set(null);
    this.view.set({ start: nextStart, end: nextStart + width });
  }

  onChartKeydown(event: KeyboardEvent): void {
    if (event.shiftKey && event.key === 'ArrowLeft') {
      event.preventDefault();
      this.panLeft();
      return;
    }
    if (event.shiftKey && event.key === 'ArrowRight') {
      event.preventDefault();
      this.panRight();
      return;
    }
    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      this.zoomIn();
      return;
    }
    if (event.key === '-') {
      event.preventDefault();
      this.zoomOut();
      return;
    }
    if (event.key === '0') {
      event.preventDefault();
      this.resetZoom();
      return;
    }

    const visible = this.coordinates().filter(p => p.x >= 70 && p.x <= 670);
    if (!visible.length) return;
    const currentIdx = visible.findIndex(p => p.timestamp === this.hoveredTimestamp());

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      const next = currentIdx < 0 ? 0 : Math.min(visible.length - 1, currentIdx + 1);
      this.hoveredTimestamp.set(visible[next].timestamp);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      const prev = currentIdx < 0 ? visible.length - 1 : Math.max(0, currentIdx - 1);
      this.hoveredTimestamp.set(visible[prev].timestamp);
    } else if (event.key === 'Home') {
      event.preventDefault();
      this.hoveredTimestamp.set(visible[0].timestamp);
    } else if (event.key === 'End') {
      event.preventDefault();
      this.hoveredTimestamp.set(visible[visible.length - 1].timestamp);
    }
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
    const coords = this.coordinates();
    let lo = 0, hi = coords.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (coords[mid].x < x) lo = mid + 1;
      else hi = mid;
    }
    let closest: PlotPoint | null = null;
    let smallestDistance = Infinity;
    for (let i = Math.max(0, lo - 1); i <= Math.min(coords.length - 1, lo); i++) {
      const point = coords[i];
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
