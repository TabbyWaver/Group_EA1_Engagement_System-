import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ShapeUtils } from 'three';
import { cutDoor, parsePath, segments, serializePath } from '../../pages/editor/path-utils';
import { Map } from './map';

describe('Map', () => {
  let component: Map;
  let fixture: ComponentFixture<Map>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Map],
      providers: [provideHttpClientTesting()],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Map);
    component = fixture.componentInstance;
    // Skip only the WebGL scene and animation loop in jsdom.
    component['init'] = () => {};
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  it('reads an editor doorway as a gap in the wall without cutting across the room floor', () => {
    const commands = parsePath('M 0 0 L 100 0 L 100 80 L 0 80 Z');
    const cut = cutDoor(commands, segments(commands)[0], [50, 0], 20);
    const walls: { x: number; y: number }[][] = [];
    component['createWallFromPoints2'] = points => walls.push(points);
    const shape = component['parseSvgPath2'](serializePath(cut));

    expect(Math.abs(ShapeUtils.area(shape.getPoints()))).toBe(8000);
    expect(walls).toEqual([
      [{ x: 0, y: 0 }, { x: 40, y: 0 }],
      [{ x: 60, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 0, y: 80 }, { x: 0, y: 0 }],
    ]);
  });

  it('loads rooms for the first floor and then for the floor selected by name', async () => {
    component.floors.set([
      { id: 10, name: 'Ground', permissions: [] },
      { id: 25, name: 'Upper', permissions: [] },
    ]);
    fixture.detectChanges();
    http.expectOne('/api/floors/10/rooms').flush([]);
    await fixture.whenStable();
    expect(component.currentFloor()?.id).toBe(10);

    const options = fixture.nativeElement.querySelectorAll('app-selector .selector-holder > button');
    expect(options[1].textContent.trim()).toBe('Upper');
    options[1].click();
    fixture.detectChanges();
    http.expectOne('/api/floors/25/rooms').flush([]);
    await fixture.whenStable();
    expect(component.currentFloor()?.id).toBe(25);
  });

  it('matches string floor IDs with numeric peak summaries and clears hover on floor change', async () => {
    component.floors.set([
      { id: '10', name: 'Ground', permissions: [] },
      { id: '25', name: 'Upper', permissions: [] },
    ]);
    component.peakSummary.set({
      venue: { floor_count: 2, room_count: 2, peak: null },
      floors: [
        { id: 10, name: 'Ground', peak: null },
        { id: 25, name: 'Upper', peak: { population: 61, timestamp: '2026-11-27T10:00:00Z' } },
      ],
    });
    fixture.detectChanges();
    http.expectOne('/api/floors/10/rooms').flush([{ id: '108', name: 'Studio', occupancy: [] }]);
    await fixture.whenStable();
    component['hoveredRoomId'].set('108');
    fixture.detectChanges();
    http.expectOne('/api/rooms/108/activities').flush([]);
    await fixture.whenStable();
    expect(component.hoveredStats()?.name).toBe('Studio');

    component.handleFloorSelect('Upper');
    fixture.detectChanges();
    http.expectOne('/api/floors/25/rooms').flush([]);
    await fixture.whenStable();
    expect(component.currentFloor()?.id).toBe('25');
    expect(component.selectedFloorPeak()?.peak?.population).toBe(61);
    expect(component['hoveredRoomId']()).toBeNull();
    expect(component.hoveredStats()).toBeNull();
  });

  it.each(['108', '9007199254740993'])('resolves mesh hover details and activities for room %s', async id => {
    const start = '2026-11-27T10:00:00Z';
    const end = '2026-11-27T11:00:00Z';
    component.event.set({ id: 42, start_time: start, end_time: end });
    component.floors.set([{ id: 10, name: 'Ground', permissions: [] }]);
    component.toggleExpanded();
    // Build real Three.js meshes without starting the WebGL renderer.
    component['ready'].set(true);
    fixture.detectChanges();
    const shape = 'M 0 0 L 100 0 L 100 80 L 0 80 Z';
    http.expectOne('/api/floors/10/rooms').flush([
      { id: '9007199254740992', name: 'Lobby', shape, max_occupancy: '90', occupancy: [] },
      { id, name: 'Studio', shape, max_occupancy: '40', occupancy: [
        { time: start, population: '12' },
        { time: '2026-11-27T10:30:00Z', population: '28' },
      ] },
    ]);
    await fixture.whenStable();
    const mesh = component['roomMeshes'][1].mesh;
    component['hoveredRoomId'].set(mesh.userData['roomId']);
    fixture.detectChanges();
    http.expectOne(`/api/rooms/${id}/activities`).flush([
      { name: 'Morning talk', start_time: start, end_time: '2026-11-27T10:29:00Z' },
      { name: 'Exhibition', start_time: start, end_time: end },
      { name: 'Workshop', start_time: '2026-11-27T10:30:00Z', end_time: end },
    ]);
    await fixture.whenStable();

    expect(component.hoveredRoom()?.name).toBe('Studio');
    expect(component.hoveredStats()).toMatchObject({ name: 'Studio', population: 12, capacity: 40 });
    const tooltip = fixture.nativeElement.querySelector('#info-box');
    const details = fixture.nativeElement.querySelector('.map-activity-section');
    expect(fixture.nativeElement.querySelector('.map-room-row.is-hovered strong').textContent).toBe('Studio');
    expect(tooltip.textContent).toContain('Studio');
    expect(tooltip.textContent).toMatch(/12\s*\/\s*40/);
    expect(details.textContent).toContain('Capacity 40');
    expect(details.textContent).toContain('Morning talk');
    expect(details.textContent).toContain('Exhibition');
    expect(details.textContent).not.toContain('Workshop');

    component.offsetMinutes.set(30);
    fixture.detectChanges();
    expect(tooltip.textContent).toMatch(/28\s*\/\s*40/);
    expect(details.textContent).toContain('Workshop');
    expect(details.textContent).not.toContain('Morning talk');

    component['hoveredRoomId'].set(null);
    fixture.detectChanges();
    expect(component.hoveredStats()).toBeNull();
    expect(details.textContent).not.toContain('Workshop');
    component['buildRooms']([]);
  });

  it('uses the last reading at or before the timeline position and keeps the overall peak', () => {
    component.event.set({
      id: 42, start_time: '2026-11-27T10:00:00Z', end_time: '2026-11-27T11:00:00Z',
    });
    component.rooms.set([{
      id: 108, name: 'Studio', shape: '', permissions: [], max_occupancy: 40,
      occupancy: [
        { time: '2026-11-27T10:30:00Z', population: 24 },
        { time: '2026-11-27T10:05:00Z', population: '12' },
      ],
    }]);

    expect(component.roomStats()[0]).toMatchObject({ id: 108, population: null, peakPopulation: 24 });
    component.offsetMinutes.set(15);
    expect(component.roomStats()[0].population).toBe(12);
    component.offsetMinutes.set(30);
    expect(component.roomStats()[0].population).toBe(24);
  });

  it('resolves duplicate timestamps deterministically and scopes room peak to the event window', () => {
    component.event.set({
      id: 42, start_time: '2026-11-27T10:00:00Z', end_time: '2026-11-27T11:00:00Z',
    });
    component.rooms.set([{
      id: '108', name: 'Studio', shape: '', permissions: [], max_occupancy: 40,
      occupancy: [
        { time: '2026-11-27T09:50:00Z', population: 38 }, // pre-event
        { time: '2026-11-27T10:15:00Z', population: 12 },
        { time: '2026-11-27T10:15:00Z', population: 26 },
        { time: '2026-11-27T11:15:00Z', population: 39 }, // post-event
      ],
    }]);

    component.offsetMinutes.set(15);
    expect(component.roomStats()[0].population).toBe(26);
    expect(component.roomStats()[0].peakPopulation).toBe(26);
  });

  it('treats activity intervals as start-inclusive and end-exclusive at shared boundaries', async () => {
    component.event.set({
      id: 42, start_time: '2026-11-27T10:00:00Z', end_time: '2026-11-27T12:00:00Z',
    });
    component.activities.set([
      { name: 'Session A', start_time: '2026-11-27T10:00:00Z', end_time: '2026-11-27T11:00:00Z', permissions: [] },
      { name: 'Session B', start_time: '2026-11-27T11:00:00Z', end_time: '2026-11-27T12:00:00Z', permissions: [] },
    ]);

    component.offsetMinutes.set(60); // 11:00 exactly
    expect(component.activeActivities().map(a => a.name)).toEqual(['Session B']);
  });

  it('visits every recorded sample at 1x playback on long events without skipping while keeping faster speeds', () => {
    vi.useFakeTimers();
    try {
      // 3-day event (3450 min): naive Math.ceil(3450/600)=6 min would skip 5-min samples!
      component.event.set({
        id: 3, start_time: '2026-11-27T13:00:00Z', end_time: '2026-11-29T22:30:00Z',
      });
      component.rooms.set([{
        id: '27', name: 'Main Stage', shape: '', permissions: [], max_occupancy: 4000,
        occupancy: [
          { time: '2026-11-27T13:00:00Z', population: 10 },
          { time: '2026-11-27T13:05:00Z', population: 500 },
          { time: '2026-11-27T13:10:00Z', population: 20 },
        ],
      }]);

      const visited: number[] = [];
      component.startPlayback();
      for (let i = 0; i < 3; i++) {
        vi.advanceTimersByTime(100);
        visited.push(component.offsetMinutes());
      }
      component.pausePlayback();

      expect(visited).toContain(5);
      expect(visited).toContain(10);

      // Faster speed still advances further per tick.
      component.offsetMinutes.set(0);
      component.playbackSpeed.set(5);
      component.startPlayback();
      vi.advanceTimersByTime(100);
      const fastOffset = component.offsetMinutes();
      component.pausePlayback();
      expect(fastOffset).toBeGreaterThan(10);
    } finally {
      vi.useRealTimers();
    }
  });

  it('M16: renders a heatmap capacity legend and indicates over-capacity and invalid capacity states', () => {
    component.event.set({
      id: 42, start_time: '2026-11-27T10:00:00Z', end_time: '2026-11-27T11:00:00Z',
    });
    component.rooms.set([
      {
        id: '101', name: 'Packed Hall', shape: '', permissions: [], max_occupancy: 40,
        occupancy: [{ time: '2026-11-27T10:00:00Z', population: 50 }],
      },
      {
        id: '102', name: 'Unrated Room', shape: '', permissions: [], max_occupancy: 0,
        occupancy: [{ time: '2026-11-27T10:00:00Z', population: 10 }],
      },
    ]);
    component.toggleExpanded();
    fixture.detectChanges();

    const legend: HTMLElement | null = fixture.nativeElement.querySelector('.map-heatmap-legend');
    expect(legend).not.toBeNull();
    expect(legend?.textContent).toContain('0%');
    expect(legend?.textContent).toContain('100%');
    expect(legend?.textContent).toMatch(/over capacity/i);
    expect(legend?.textContent).toMatch(/no data|unavailable/i);

    const rows: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll('.map-room-list .map-room-row');
    expect(rows[0].textContent).toContain('125%');
    expect(rows[0].textContent).toMatch(/over capacity/i);
    expect(rows[1].textContent).toMatch(/capacity unavailable/i);
  });

  it('M15: exposes a reset-view button that invokes camera fitting', () => {
    const fitSpy = vi.fn();
    component['fitBuildingToView'] = fitSpy;
    fixture.detectChanges();

    const resetBtn: HTMLButtonElement | null = fixture.nativeElement.querySelector('.map-reset-button');
    expect(resetBtn).not.toBeNull();
    resetBtn?.click();
    expect(fitSpy).toHaveBeenCalledTimes(1);
  });

  it('M18: caches parsed room occupancy series so timeline scrubbing does not re-parse timestamps', () => {
    component.event.set({
      id: 42, start_time: '2026-11-27T10:00:00Z', end_time: '2026-11-27T11:00:00Z',
    });
    component.rooms.set([{
      id: '108', name: 'Studio', shape: '', permissions: [], max_occupancy: 40,
      occupancy: [
        { time: '2026-11-27T10:00:00Z', population: 10 },
        { time: '2026-11-27T10:15:00Z', population: 20 },
        { time: '2026-11-27T10:30:00Z', population: 30 },
      ],
    }]);

    // Trigger initial parse and cache warm-up.
    expect(component.roomStats()[0].population).toBe(10);

    const parseSpy = vi.spyOn(Date, 'parse');
    try {
      component.offsetMinutes.set(15);
      expect(component.roomStats()[0].population).toBe(20);
      component.offsetMinutes.set(30);
      expect(component.roomStats()[0].population).toBe(30);
      expect(parseSpy).not.toHaveBeenCalled();
    } finally {
      parseSpy.mockRestore();
    }
  });

  it('M19: disposes owned Three.js building meshes when the component is destroyed', () => {
    component['ready'].set(true);
    component['buildRooms']([
      {
        id: '108', name: 'Studio', shape: 'M 0 0 L 100 0 L 100 80 L 0 80 Z',
        permissions: [], max_occupancy: 40, occupancy: [],
      },
    ]);
    const mesh = component['roomMeshes'][0].mesh;
    const geoDispose = vi.spyOn(mesh.geometry, 'dispose');
    const matDispose = vi.spyOn(mesh.material, 'dispose');

    fixture.destroy();

    expect(geoDispose).toHaveBeenCalledTimes(1);
    expect(matDispose).toHaveBeenCalledTimes(1);
    expect(component['roomMeshes'].length).toBe(0);
  });

  it('M25: supports persistent room selection for keyboard/touch users without removing hover', async () => {
    const start = '2026-11-27T10:00:00Z';
    const end = '2026-11-27T11:00:00Z';
    component.event.set({ id: 42, start_time: start, end_time: end });
    component.floors.set([{ id: 10, name: 'Ground', permissions: [] }]);
    fixture.detectChanges();
    http.expectOne('/api/floors/10/rooms').flush([
      { id: '108', name: 'Studio', shape: '', permissions: [], max_occupancy: 40, occupancy: [{ time: start, population: 18 }] },
      { id: '109', name: 'Lobby', shape: '', permissions: [], max_occupancy: 80, occupancy: [{ time: start, population: 25 }] },
    ]);
    await fixture.whenStable();
    fixture.detectChanges();

    // Hovering a room alone must NOT mount the inline panel (prevents scroll/layout flicker).
    component['hoveredRoomId'].set('109');
    fixture.detectChanges();
    http.expectOne('/api/rooms/109/activities').flush([]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.map-selected-panel')).toBeNull();
    component['hoveredRoomId'].set(null);
    fixture.detectChanges();

    // Select a room via the keyboard-accessible room button without expanding or hovering.
    const roomBtn: HTMLButtonElement | null = fixture.nativeElement.querySelector('.map-room-chip');
    expect(roomBtn).not.toBeNull();
    roomBtn?.click();
    fixture.detectChanges();
    http.expectOne('/api/rooms/108/activities').flush([
      { name: 'Design Review', start_time: start, end_time: end, permissions: [] },
    ]);
    await fixture.whenStable();
    fixture.detectChanges();

    // Selected room details & activities stay visible even with no pointer hover.
    expect(component.hoveredStats()).toBeNull();
    const panel: HTMLElement | null = fixture.nativeElement.querySelector('.map-selected-panel');
    expect(panel?.textContent).toContain('Studio');
    expect(panel?.textContent).toContain('18 / 40');
    expect(panel?.textContent).toContain('Design Review');
  });

  it('M26: expanded map acts as an accessible dialog with focus trap, Escape close, and focus restoration', async () => {
    fixture.detectChanges();
    const expandBtn: HTMLButtonElement = fixture.nativeElement.querySelector('button[aria-label="Expand map"]');
    expandBtn.focus();
    expandBtn.click();
    fixture.detectChanges();
    await Promise.resolve();

    const shell: HTMLElement = fixture.nativeElement.querySelector('.map-shell');
    expect(shell.getAttribute('role')).toBe('dialog');
    expect(shell.getAttribute('aria-modal')).toBe('true');
    expect(shell.contains(document.activeElement)).toBe(true);

    // Tab at last focusable element wraps back to first focusable element inside the dialog.
    const focusables = Array.from(
      shell.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')
    );
    expect(focusables.length).toBeGreaterThan(1);
    const last = focusables[focusables.length - 1];
    last.focus();
    last.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(focusables[0]);

    // Escape closes the dialog and restores focus to the trigger button.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    await Promise.resolve();
    expect(component.expanded()).toBe(false);
    expect(shell.getAttribute('role')).toBeNull();
    expect(document.activeElement).toBe(expandBtn);
  });

  it('K16: displays Low/Medium/High occupancy legend text and supports toggling 3D room labels', () => {
    fixture.detectChanges();
    const legend: HTMLElement = fixture.nativeElement.querySelector('.map-heatmap-legend');
    expect(legend.textContent).toContain('Low (0%)');
    expect(legend.textContent).toContain('Medium (50%)');
    expect(legend.textContent).toContain('High (100%)');

    const labelsBtn: HTMLButtonElement = fixture.nativeElement.querySelector('.map-labels-button');
    expect(labelsBtn.getAttribute('aria-pressed')).toBe('true');
    labelsBtn.click();
    fixture.detectChanges();
    expect(component.showLabels()).toBe(false);
    expect(labelsBtn.getAttribute('aria-pressed')).toBe('false');
  });

  it('K6 Test 9 & K8 Test 22/23: verifies hotspot heatmap shading, forward/backward replay, and room-level occupancy', () => {
    const t0 = '2026-11-27T10:00:00Z';
    const t1 = '2026-11-27T10:30:00Z';
    const shape = 'M 0 0 L 100 0 L 100 80 L 0 80 Z';
    component.event.set({ id: 99, start_time: t0, end_time: '2026-11-27T11:00:00Z' });
    component['ready'].set(true);
    component.rooms.set([
      {
        id: '1', name: 'Room A', shape, permissions: [], max_occupancy: 60,
        occupancy: [{ time: t0, population: 100 }, { time: t1, population: 20 }],
      },
      {
        id: '2', name: 'Room B', shape, permissions: [], max_occupancy: 60,
        occupancy: [{ time: t0, population: 50 }, { time: t1, population: 50 }],
      },
      {
        id: '3', name: 'Room C', shape, permissions: [], max_occupancy: 60,
        occupancy: [{ time: t0, population: 10 }, { time: t1, population: 10 }],
      },
    ]);
    fixture.detectChanges();

    // Test 9: At 10:00 (capacity/threshold = 60), Room A (100) is over capacity (red), B (50) and C (10) are not.
    const statsAtStart = component.roomStats();
    expect(statsAtStart[0]).toMatchObject({ name: 'Room A', population: 100, isOverCapacity: true });
    expect(statsAtStart[1]).toMatchObject({ name: 'Room B', population: 50, isOverCapacity: false });
    expect(statsAtStart[2]).toMatchObject({ name: 'Room C', population: 10, isOverCapacity: false });

    const colorA0 = component['roomMeshes'][0].mesh.material.color.getHexString();
    const colorC0 = component['roomMeshes'][2].mesh.material.color.getHexString();
    expect(colorA0).toBe('ff2020'); // clamped red at >= 100% capacity
    expect(colorC0).not.toBe('ff2020');

    // Test 22: Moving forward to 10:30 updates Room A occupancy & shading; moving backward restores 10:00 state.
    component.offsetMinutes.set(30);
    fixture.detectChanges();
    expect(component.roomStats()[0]).toMatchObject({ population: 20, isOverCapacity: false });
    expect(component['roomMeshes'][0].mesh.material.color.getHexString()).not.toBe('ff2020');

    component.offsetMinutes.set(0);
    fixture.detectChanges();
    expect(component.roomStats()[0]).toMatchObject({ population: 100, isOverCapacity: true });
    expect(component['roomMeshes'][0].mesh.material.color.getHexString()).toBe('ff2020');

    // Test 23: Selecting Room B displays exact authoritative occupancy (50 / 60).
    component.toggleRoomSelection('2');
    fixture.detectChanges();
    http.expectOne('/api/rooms/2/activities').flush([]);
    expect(component.inspectedStats()).toMatchObject({ name: 'Room B', population: 50, capacity: 60 });
  });
});
