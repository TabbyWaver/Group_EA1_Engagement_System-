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
