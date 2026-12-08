import { Component, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { httpResource } from '@angular/common/http';

import { Map } from '../../components/map/map';
import { OccupancyChart } from '../../components/analytics/occupancy-chart';
import { mockAnalyticsRoom } from '../../components/analytics/analytics.mock';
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

  // Temporary mock data for testing the chart.
  mockRoom = mockAnalyticsRoom;

  back() {
    this.router.navigate(['/home']);
  }
}
