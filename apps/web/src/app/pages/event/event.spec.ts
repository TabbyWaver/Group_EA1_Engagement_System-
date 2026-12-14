import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Map } from '../../components/map/map';
import type { ApiId } from '../../models/events';
import { Event } from './event';

// The map loads its own data and requires WebGL; test the analytics controls here.
@Component({ selector: 'app-map', template: '' })
class MapStub {
  event_id = input<ApiId>();
}

describe('Event', () => {
  let component: Event;
  let fixture: ComponentFixture<Event>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Event],
      providers: [provideRouter([]), provideHttpClientTesting()],
    }).overrideComponent(Event, {
      remove: { imports: [Map] },
      add: { imports: [MapStub] },
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Event);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('event_id', 42);
    fixture.detectChanges();
    http.expectOne('/api/events/42').flush({ id: 42, name: 'Open Day' });
  });

  afterEach(() => http.verify());

  it('shows the event without requesting rooms when there are no floors', async () => {
    http.expectOne('/api/events/42/floors').flush([]);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('h1').textContent).toBe('Open Day');
    expect(component.currentFloor()).toBeUndefined();
    expect(component.currentRoom()).toBeUndefined();
  });

  it.each(['25', '9007199254740993'])('loads PostgreSQL floor %s and displays its room analytics', async id => {
    http.expectOne('/api/events/42/floors').flush([
      { id: '10', name: 'Ground' },
      { id, name: 'Upper' },
    ]);
    await expect.poll(() => component.currentFloor()?.id).toBe('10');
    TestBed.tick();
    http.expectOne('/api/floors/10/rooms').flush([{ id: '101', name: 'Lobby', occupancy: [] }]);
    await fixture.whenStable();

    const select: HTMLSelectElement = fixture.nativeElement.querySelector('.analytics-controls select');
    select.value = id;
    select.dispatchEvent(new globalThis.Event('change'));
    TestBed.tick();
    expect(component.currentFloor()?.id).toBe(id);
    http.expectOne(`/api/floors/${id}/rooms`).flush([{
      id: '201', name: 'Auditorium', max_occupancy: '80',
      occupancy: [{ time: '2026-11-27T10:00:00Z', population: '37' }],
    }]);
    await fixture.whenStable();
    const chart = fixture.nativeElement.querySelector('app-occupancy-chart');
    expect(chart.querySelector('.chart-header p').textContent).toBe('Auditorium');
    expect(chart.querySelector('.chart-footer').textContent).toContain('Latest recorded: 37');
    expect(chart.querySelector('.chart-footer').textContent).toContain('Capacity: 80');
  });

  it('distinguishes adjacent BIGINT room IDs beyond the safe integer range', async () => {
    http.expectOne('/api/events/42/floors').flush([{ id: '10', name: 'Ground' }]);
    await expect.poll(() => component.currentFloor()?.id).toBe('10');
    TestBed.tick();
    http.expectOne('/api/floors/10/rooms').flush([
      { id: '9007199254740992', name: 'Lobby', occupancy: [] },
      { id: '9007199254740993', name: 'Hall', occupancy: [] },
    ]);
    await fixture.whenStable();
    component.selectRoom('9007199254740993');
    expect(component.currentRoom()?.name).toBe('Hall');
  });

  it('does not substitute the first floor for an unmatched explicit selection', async () => {
    http.expectOne('/api/events/42/floors').flush([{ id: '10', name: 'Ground' }]);
    await expect.poll(() => component.currentFloor()?.id).toBe('10');
    TestBed.tick();
    http.expectOne('/api/floors/10/rooms').flush([]);
    await fixture.whenStable();
    component.selectFloor('999');
    TestBed.tick();
    expect(component.currentFloor()).toBeUndefined();
    expect(component.currentRoom()).toBeUndefined();
  });

  it('selects rooms by ID even with duplicate names and resets selection on floor change', async () => {
    http.expectOne('/api/events/42/floors').flush([
      { id: 10, name: 'Ground' },
      { id: 25, name: 'Upper' },
    ]);
    // Wait for the floors resource, not the whole fixture: rooms are still pending.
    await expect.poll(() => component.currentFloor()?.id).toBe(10);
    TestBed.tick();
    http.expectOne('/api/floors/10/rooms').flush([
      { id: 101, name: 'Studio', occupancy: [] },
      { id: 108, name: 'Studio', occupancy: [] },
    ]);
    await fixture.whenStable();
    expect(component.currentRoom()?.id).toBe(101);

    component.selectRoom('108');
    expect(component.currentRoom()?.id).toBe(108);

    component.selectFloor('25');
    TestBed.tick();
    http.expectOne('/api/floors/25/rooms').flush([{ id: 201, name: 'Hall', occupancy: [] }]);
    await fixture.whenStable();
    expect(component.currentFloor()?.id).toBe(25);
    expect(component.currentRoom()?.id).toBe(201);
  });

  it('renders human-readable date_and_time and structured start_time without crashing DatePipe', async () => {
    http.expectOne('/api/events/42/floors').flush([]);
    await fixture.whenStable();

    component.event.set({
      id: 42,
      name: 'Winter Music Festival',
      url: null,
      date_and_time: 'Friday 27 to Sunday 29 November 2026',
      start_time: '2026-11-27T13:00:00.000Z',
      end_time: '2026-11-29T22:30:00.000Z',
      rooms: {},
      permissions: 'edit',
    } as any);
    expect(() => fixture.detectChanges()).not.toThrow();
    const meta = fixture.nativeElement.querySelector('.event-meta')?.textContent ?? '';
    expect(meta).toContain('2026');
    expect(meta).toContain('edit');
  });

  it('shows floor error state without throwing when floors request fails', async () => {
    http.expectOne('/api/events/42/floors').flush(
      { error: 'Failed to fetch floors' },
      { status: 500, statusText: 'Server Error' }
    );
    await fixture.whenStable();
    expect(() => fixture.detectChanges()).not.toThrow();
    expect(component.currentFloor()).toBeUndefined();
    expect(component.currentRoom()).toBeUndefined();
    expect(fixture.nativeElement.textContent).toContain("Couldn't load the floors.");
  });

  it('shows room error state without throwing when rooms request fails', async () => {
    http.expectOne('/api/events/42/floors').flush([{ id: '10', name: 'Ground' }]);
    await expect.poll(() => component.currentFloor()?.id).toBe('10');
    TestBed.tick();
    http.expectOne('/api/floors/10/rooms').flush(
      { error: 'Failed to fetch rooms' },
      { status: 500, statusText: 'Server Error' }
    );
    await fixture.whenStable();
    expect(() => fixture.detectChanges()).not.toThrow();
    expect(component.currentRoom()).toBeUndefined();
    expect(fixture.nativeElement.textContent).toContain("Couldn't load room activity.");
  });
});
