import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { AnalyticsRoom } from './analytics.models';
import { OccupancyChart } from './occupancy-chart';

describe('OccupancyChart', () => {
  let fixture: ComponentFixture<OccupancyChart>;
  let component: OccupancyChart;

  const baseRoom: AnalyticsRoom = {
    id: '108',
    name: 'Studio',
    shape: '',
    max_occupancy: 40,
    occupancy: [
      { time: '2026-11-27T09:45:00Z', population: 38 }, // pre-event
      { time: '2026-11-27T10:00:00Z', population: 10 },
      { time: '2026-11-27T10:30:00Z', population: 30 },
      { time: '2026-11-27T11:00:00Z', population: 20 },
      { time: '2026-11-27T11:15:00Z', population: 39 }, // post-event
    ],
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OccupancyChart],
    }).compileComponents();

    fixture = TestBed.createComponent(OccupancyChart);
    component = fixture.componentInstance;
  });

  it('uses a stepped (hold-last-value) polyline so intermediate values match the map', () => {
    fixture.componentRef.setInput('room', {
      ...baseRoom,
      occupancy: [
        { time: '2026-11-27T10:00:00Z', population: 10 },
        { time: '2026-11-27T11:00:00Z', population: 30 },
      ],
    });
    fixture.detectChanges();

    const points = component.chartPoints().split(' ').map(pair => pair.split(',').map(Number));
    // Expect a horizontal hold at y(10) until x(11:00), then a vertical step to y(30).
    expect(points.length).toBeGreaterThanOrEqual(3);
    expect(points[1][0]).toBeCloseTo(points[2][0], 3);
    expect(points[1][1]).toBeCloseTo(points[0][1], 3);
    expect(points[2][1]).not.toBeCloseTo(points[0][1], 3);
  });

  it('uses the official event start/end interval for the default view and stats without discarding records', () => {
    fixture.componentRef.setInput('room', baseRoom);
    fixture.componentRef.setInput('eventStart', '2026-11-27T10:00:00Z');
    fixture.componentRef.setInput('eventEnd', '2026-11-27T11:00:00Z');
    fixture.detectChanges();

    // Default view is bounded by official event start/end (10:00 - 11:00), not 09:45 - 11:15.
    expect(component.view().start).toBe(Date.parse('2026-11-27T10:00:00Z'));
    expect(component.view().end).toBe(Date.parse('2026-11-27T11:00:00Z'));
    // Peak and latest reflect the official event window (30 and 20), not post-event 39.
    expect(component.peakReading()?.population).toBe(30);
    expect(component.latestPopulation()).toBe(20);
  });

  it('M04: clearly labels full-event stats and shows visible-range stats when zoomed in', () => {
    fixture.componentRef.setInput('room', {
      ...baseRoom,
      occupancy: [
        { time: '2026-11-27T10:00:00Z', population: 5 },
        { time: '2026-11-27T10:15:00Z', population: 15 },
        { time: '2026-11-27T14:00:00Z', population: 40 },
        { time: '2026-11-27T18:00:00Z', population: 10 },
      ],
    });
    fixture.componentRef.setInput('eventStart', '2026-11-27T10:00:00Z');
    fixture.componentRef.setInput('eventEnd', '2026-11-27T18:00:00Z');
    component.toggleExpanded();
    // Zoom to 10:00 - 11:00 where peak is 15 (full event peak is 40).
    component.view.set({
      start: Date.parse('2026-11-27T10:00:00Z'),
      end: Date.parse('2026-11-27T11:00:00Z'),
    });
    fixture.detectChanges();

    const statsEl: HTMLElement = fixture.nativeElement.querySelector('.expanded-stats');
    expect(statsEl.textContent).toMatch(/full event/i);
    expect(statsEl.textContent).toContain('40 people');
    expect(statsEl.textContent).toMatch(/visible range/i);
    expect(statsEl.textContent).toContain('15 people');
  });

  it('M05: handles a single occupancy reading safely without duplicate ticks or NaN coordinates', () => {
    fixture.componentRef.setInput('room', {
      ...baseRoom,
      occupancy: [{ time: '2026-11-27T10:00:00Z', population: 18 }],
    });
    fixture.detectChanges();

    expect(component.coordinates().length).toBe(1);
    expect(Number.isFinite(component.coordinates()[0].x)).toBe(true);
    expect(Number.isFinite(component.coordinates()[0].y)).toBe(true);
    expect(component.xTicks().length).toBe(1);
    expect(fixture.nativeElement.querySelector('circle.single-point-marker')).not.toBeNull();
  });

  it('M05: handles large occupancy histories without stack overflow and keeps SVG points bounded', () => {
    const start = Date.parse('2026-11-01T00:00:00Z');
    const largeOccupancy = Array.from({ length: 130_000 }, (_, i) => ({
      time: new Date(start + i * 1000).toISOString(),
      population: i % 50,
    }));
    fixture.componentRef.setInput('room', {
      ...baseRoom,
      max_occupancy: 100,
      occupancy: largeOccupancy,
    });
    fixture.detectChanges();
    component.resetZoom();
    fixture.detectChanges();

    expect(component.maxPopulation()).toBe(100);
    const pointPairs = component.chartPoints().split(' ').filter(Boolean);
    expect(pointPairs.length).toBeGreaterThan(2);
    expect(pointPairs.length).toBeLessThan(4000);
  });

  it('M25: supports keyboard inspection of chart readings and keyboard/button panning', () => {
    fixture.componentRef.setInput('room', {
      ...baseRoom,
      occupancy: [
        { time: '2026-11-27T10:00:00Z', population: 10 },
        { time: '2026-11-27T11:00:00Z', population: 25 },
        { time: '2026-11-27T14:00:00Z', population: 40 },
        { time: '2026-11-27T18:00:00Z', population: 15 },
      ],
    });
    fixture.componentRef.setInput('eventStart', '2026-11-27T10:00:00Z');
    fixture.componentRef.setInput('eventEnd', '2026-11-27T18:00:00Z');
    fixture.detectChanges();

    const chartRegion: HTMLElement | null = fixture.nativeElement.querySelector('.chart-container[tabindex="0"]');
    expect(chartRegion).not.toBeNull();
    chartRegion?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();

    expect(component.hoveredPoint()).not.toBeNull();
    const liveStatus: HTMLElement | null = fixture.nativeElement.querySelector('.chart-reading-status');
    expect(liveStatus?.textContent).toContain('people');

    // Zoomed-in view can pan with keyboard Shift+ArrowRight or pan button.
    const initialStart = component.view().start;
    const panRightBtn: HTMLButtonElement | null = fixture.nativeElement.querySelector('button[aria-label="Pan right"]');
    expect(panRightBtn).not.toBeNull();
    if (panRightBtn && !panRightBtn.disabled) {
      panRightBtn.click();
      fixture.detectChanges();
      expect(component.view().start).toBeGreaterThan(initialStart);
    }
  });

  it('M26: expanded chart manages dialog focus, traps Tab, and restores focus on Escape', async () => {
    fixture.componentRef.setInput('room', baseRoom);
    fixture.detectChanges();

    const expandBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.expand-button');
    expandBtn.focus();
    expandBtn.click();
    fixture.detectChanges();
    await Promise.resolve();

    const dialog: HTMLElement = fixture.nativeElement.querySelector('.chart-card');
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.contains(document.activeElement)).toBe(true);

    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex]:not([tabindex="-1"])')
    );
    const last = focusables[focusables.length - 1];
    last.focus();
    last.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(focusables[0]);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    await Promise.resolve();
    expect(component.expanded()).toBe(false);
    expect(document.activeElement).toBe(expandBtn);
  });
});
