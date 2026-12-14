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

    const options = fixture.nativeElement.querySelectorAll('app-selector .selector-holder > div');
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
});
