import { Component, computed, input, signal } from '@angular/core';
import { AnalyticsRoom } from './analytics.models';
import { getOccupancyHistory } from './analytics.utils';

@Component({
  selector: 'app-occupancy-chart',
  standalone: true,
  template: `
    <section class="chart-card">
      <header class="chart-header">
        <div>
          <h2>Occupancy Over Time</h2>
          <p>{{ room().name }}</p>
        </div>
        <span class="chart-badge">Occupancy</span>
      </header>

      @if (history().length > 0) {
        <div class="chart-container">
          <svg
            viewBox="0 0 700 310"
            role="img"
            [attr.aria-label]="'Occupancy history for ' + room().name"
          >
            <!-- Horizontal grid and Y-axis values -->
            @for (tick of yTicks(); track tick.value) {
              <line
                x1="70"
                [attr.y1]="tick.y"
                x2="670"
                [attr.y2]="tick.y"
                stroke="#94a3b8"
                stroke-opacity="0.2"
              />

              <text
                x="58"
                [attr.y]="tick.y + 4"
                text-anchor="end"
                class="axis-label"
              >
                {{ tick.value }}
              </text>
            }

            <!-- Time labels -->
            @for (tick of xTicks(); track $index) {
              <text
                [attr.x]="tick.x"
                y="263"
                text-anchor="middle"
                class="axis-label"
              >
                {{ tick.label }}
              </text>
            }

            <!-- Axis titles -->
            <text x="70" y="18" class="axis-title">
              Occupancy (people)
            </text>

            <text
              x="370"
              y="297"
              text-anchor="middle"
              class="axis-title"
            >
              Time
            </text>

            <!-- Room capacity reference line -->
            @if (capacityY() !== null) {
              <line
                x1="70"
                [attr.y1]="capacityY()"
                x2="670"
                [attr.y2]="capacityY()"
                stroke="#f59e0b"
                stroke-width="1.5"
                stroke-dasharray="6 5"
              />

              <text
                x="665"
                [attr.y]="capacityY()! - 7"
                text-anchor="end"
                class="capacity-label"
              >
                Capacity: {{ room().max_occupancy }}
              </text>
            }

            <!-- Occupancy line -->
            <polyline
              [attr.points]="chartPoints()"
              fill="none"
              stroke="#5DFF00"
              stroke-width="3"
              stroke-linecap="round"
              stroke-linejoin="round"
              pointer-events="none"
            />

            <!-- Data point markers -->
            @for (point of coordinates(); track $index) {
              <circle
                [attr.cx]="point.x"
                [attr.cy]="point.y"
                [attr.r]="hoveredIndex() === $index ? 6 : 4"
                fill="#5DFF00"
                pointer-events="none"
              />
            }

            <!-- Hover interaction area -->
            <rect
              x="70"
              y="35"
              width="600"
              height="200"
              fill="transparent"
              (mousemove)="onChartMove($event)"
              (mouseleave)="hoveredIndex.set(null)"
            />

            <!-- Hover tooltip -->
            @if (hoveredPoint(); as point) {
              <line
                [attr.x1]="point.x"
                y1="35"
                [attr.x2]="point.x"
                y2="235"
                stroke="#cbd5e1"
                stroke-opacity="0.55"
                stroke-dasharray="4 4"
                pointer-events="none"
              />

              <circle
                [attr.cx]="point.x"
                [attr.cy]="point.y"
                r="7"
                fill="#5DFF00"
                stroke="#ffffff"
                stroke-width="2"
                pointer-events="none"
              />

              <g pointer-events="none">
                <rect
                  [attr.x]="tooltipX()"
                  [attr.y]="tooltipY()"
                  width="176"
                  height="57"
                  rx="8"
                  fill="#102b35"
                  stroke="#64748b"
                />

                <text
                  [attr.x]="tooltipX() + 12"
                  [attr.y]="tooltipY() + 22"
                  fill="#cbd5e1"
                  font-size="12"
                >
                  {{ point.label }}
                </text>

                <text
                  [attr.x]="tooltipX() + 12"
                  [attr.y]="tooltipY() + 43"
                  fill="#ffffff"
                  font-size="15"
                  font-weight="bold"
                >
                  {{ point.population }} people
                </text>
              </g>
            }
          </svg>
        </div>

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
    .chart-card {
      padding: 24px;
      border: 1px solid #64748b55;
      border-radius: 14px;
      margin-top: 20px;
      background: rgba(255,255,255,0.015);
    }

    .chart-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
    }

    h2 {
      margin: 0 0 6px;
      font-size: 20px;
    }

    .chart-header p {
      margin: 0;
      opacity: 0.7;
    }

    .chart-badge {
      padding: 5px 10px;
      background: #5dff001c;
      color: #5DFF00;
      border-radius: 20px;
      font-size: 12px;
    }

    .chart-container {
      width: 100%;
      margin-top: 18px;
    }

    svg {
      display: block;
      width: 100%;
      height: auto;
    }

    .axis-label {
      fill: #aab9c9;
      font-size: 12px;
    }

    .axis-title {
      fill: #e2e8f0;
      font-size: 12px;
      font-weight: 500;
    }

    .capacity-label {
      fill: #f59e0b;
      font-size: 11px;
    }

    .chart-legend {
      display: flex;
      flex-wrap: wrap;
      gap: 20px;
      font-size: 12px;
      color: #cbd5e1;
      margin: 6px 0 16px;
    }

    .chart-legend span {
      display: flex;
      align-items: center;
      gap: 7px;
    }

    .dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: #5DFF00;
    }

    .dash {
      width: 20px;
      border-top: 2px dashed #f59e0b;
    }

    .chart-footer {
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      font-size: 14px;
    }

    .empty {
      padding: 30px 0;
      opacity: 0.65;
    }
  `]
})
export class OccupancyChart {
  room = input.required<AnalyticsRoom>();

  hoveredIndex = signal<number | null>(null);

  history = computed(() => getOccupancyHistory(this.room()));

  maxPopulation = computed(() => {
    const largest = Math.max(
      1,
      Number(this.room().max_occupancy) || 0,
      ...this.history().map(p => p.population)
    );

    return Math.ceil(largest / 4) * 4;
  });

  coordinates = computed(() => {
    const readings = this.history();
    if (!readings.length) return [];

    const start = readings[0].timestamp;
    const end = readings[readings.length - 1].timestamp;
    const duration = end - start;

    return readings.map(reading => ({
      x: duration > 0
        ? 70 + ((reading.timestamp - start) / duration) * 600
        : 370,
      y: 235 - (reading.population / this.maxPopulation()) * 200,
      population: reading.population,
      label: new Date(reading.timestamp).toLocaleString([], {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      })
    }));
  });

  chartPoints = computed(() =>
    this.coordinates().map(p => `${p.x},${p.y}`).join(' ')
  );

  yTicks = computed(() =>
    Array.from({ length: 5 }, (_, i) => ({
      value: (this.maxPopulation() / 4) * i,
      y: 235 - i * 50
    }))
  );

  xTicks = computed(() => {
    const readings = this.history();
    if (!readings.length) return [];

    const start = readings[0].timestamp;
    const end = readings[readings.length - 1].timestamp;

    if (start === end) {
      return [{
        x: 370,
        label: this.formatTime(start)
      }];
    }

    return Array.from({ length: 5 }, (_, i) => {
      const fraction = i / 4;
      return {
        x: 70 + fraction * 600,
        label: this.formatTime(start + (end - start) * fraction)
      };
    });
  });

  capacityY = computed(() => {
    const capacity = Number(this.room().max_occupancy);

    if (!Number.isFinite(capacity) || capacity <= 0) {
      return null;
    }

    return 235 - (capacity / this.maxPopulation()) * 200;
  });

  hoveredPoint = computed(() => {
    const index = this.hoveredIndex();

    return index === null
      ? null
      : this.coordinates()[index] ?? null;
  });

  tooltipX = computed(() => {
    const point = this.hoveredPoint();
    return point ? Math.min(514, Math.max(70, point.x + 12)) : 70;
  });

  tooltipY = computed(() => {
    const point = this.hoveredPoint();

    if (!point) return 50;

    return point.y < 110 ? point.y + 12 : point.y - 69;
  });

  latestPopulation = computed(() =>
    this.history().at(-1)?.population ?? 0
  );

  onChartMove(event: MouseEvent): void {
    const target = event.currentTarget as SVGRectElement;
    const rect = target.getBoundingClientRect();

    if (rect.width === 0) return;

    const fraction = Math.max(
      0,
      Math.min(1, (event.clientX - rect.left) / rect.width)
    );

    const mouseX = 70 + fraction * 600;
    const points = this.coordinates();

    if (!points.length) {
      this.hoveredIndex.set(null);
      return;
    }

    let closestIndex = 0;
    let smallestDistance = Infinity;

    points.forEach((point, index) => {
      const distance = Math.abs(point.x - mouseX);

      if (distance < smallestDistance) {
        smallestDistance = distance;
        closestIndex = index;
      }
    });

    this.hoveredIndex.set(closestIndex);
  }

  private formatTime(timestamp: number): string {
    return new Date(timestamp).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  }
}
