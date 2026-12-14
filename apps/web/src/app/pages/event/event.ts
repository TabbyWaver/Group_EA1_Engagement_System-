import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { httpResource } from '@angular/common/http';
import { Map, Floor, Room } from '../../components/map/map';
import { OccupancyChart } from '../../components/analytics/occupancy-chart';
import { ApiId, EventDetails, findById } from '../../models/events';

@Component({
  imports: [Map, OccupancyChart, RouterLink, DatePipe],
  selector: 'app-event',
  styleUrl: './event.css',
  templateUrl: './event.html',
})
export class Event {
  private router = inject(Router);

  event_id = input.required<ApiId>();

  event = httpResource<EventDetails>(
    () => `/api/events/${encodeURIComponent(this.event_id())}`
  );

  // Retrieve the floors belonging to this event.
  floors = httpResource<Floor[]>(
    () => `/api/events/${encodeURIComponent(this.event_id())}/floors`
  );

  selectedFloorId = linkedSignal<ApiId, string | null>({
    source: this.event_id,
    computation: () => null,
  });

  floorList = computed(() =>
    this.floors.hasValue() ? this.floors.value() : []
  );

  currentFloor = computed(() => {
    const floors = this.floorList();

    const selectedId = this.selectedFloorId();
    return selectedId === null ? floors[0] : findById(floors, selectedId);
  });

  // Retrieve rooms and historical occupancy for the selected floor.
  rooms = httpResource<Room[]>(() => {
    const floor = this.currentFloor();

    return floor
      ? `/api/floors/${encodeURIComponent(floor.id)}/rooms`
      : undefined;
  });

  selectedRoomId = linkedSignal<ApiId | undefined, string | null>({
    source: () => this.currentFloor()?.id,
    computation: () => null,
  });

  roomList = computed(() =>
    this.rooms.hasValue() ? this.rooms.value() : []
  );

  currentRoom = computed(() => {
    const rooms = this.roomList();
    const selectedId = this.selectedRoomId();

    return selectedId === null ? rooms[0] : findById(rooms, selectedId);
  });

  eventStartDate = computed(() => {
    if (!this.event.hasValue()) return null;
    const raw = this.event.value().start_time;
    if (!raw) return null;
    const ms = Date.parse(raw);
    return Number.isNaN(ms) ? null : new Date(ms);
  });

  selectFloor(value: string) {
    this.selectedFloorId.set(value);
  }

  selectRoom(value: string) {
    this.selectedRoomId.set(value);
  }

  back() {
    this.router.navigate(['/home']);
  }
}
