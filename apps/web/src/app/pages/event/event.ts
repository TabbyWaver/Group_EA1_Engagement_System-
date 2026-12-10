import { Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { httpResource } from '@angular/common/http';
import { Map, Floor, Room } from '../../components/map/map';
import { OccupancyChart } from '../../components/analytics/occupancy-chart';
import { EventDetails } from '../../models/events';
import { DatePipe } from '@angular/common';

@Component({
  imports: [Map, OccupancyChart, RouterLink, DatePipe,],
  selector: 'app-event',
  styleUrl: './event.css',
  templateUrl: './event.html',
})
export class Event {
  private router = inject(Router);

  event_id = input.required<number>();

  event = httpResource<EventDetails>(
    () => `/api/events/${encodeURIComponent(this.event_id())}`
  );

  // Retrieve the floors belonging to this event.
  floors = httpResource<Floor[]>(
    () => `/api/events/${encodeURIComponent(this.event_id())}/floors`
  );

  selectedFloorId = signal<number | null>(null);

  currentFloor = computed(() => {
    const floors = this.floors.value() ?? [];

    return floors.find(f => f.id === this.selectedFloorId())
      ?? floors[0];
  });

  // Retrieve rooms and historical occupancy for the selected floor.
  rooms = httpResource<Room[]>(() => {
    const floor = this.currentFloor();

    return floor
      ? `/api/floors/${encodeURIComponent(floor.id)}/rooms`
      : undefined;
  });

  selectedRoomId = signal<number | null>(null);

  currentRoom = computed(() => {
    const rooms = this.rooms.value() ?? [];
    const selectedId = this.selectedRoomId();

    if (selectedId === null) {
      return rooms[0];
    }

    return rooms.find(r => Number(r.id) === selectedId);
  });


  selectFloor(value: string) {
    this.selectedFloorId.set(Number(value));
    this.selectedRoomId.set(null);
  }

  selectRoom(value: string) {
    this.selectedRoomId.set(Number(value));
  }

  back() {
    this.router.navigate(['/home']);
  }
}
