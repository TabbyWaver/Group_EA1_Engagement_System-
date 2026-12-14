import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Map } from '../../components/map/map';
import { Event } from './event';

// The map loads its own data and requires WebGL; test the analytics controls here.
@Component({ selector: 'app-map', template: '' })
class MapStub {
  event_id = input<number>();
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
});
