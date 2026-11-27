import { Component, inject, input, effect } from '@angular/core';
import { Router } from '@angular/router';
import { Map } from '../../components/map/map';
import { httpResource } from '@angular/common/http';
import { EventDetails } from '../../models/events';

@Component({
    imports: [Map],
    selector: 'app-event',
    styleUrl: './event.css',
    templateUrl: './event.html',
})
export class Event {
    private router = inject(Router);

    event_id = input.required<number>();// pre decoded

    event = httpResource<EventDetails>(
        () => `/api/events/${encodeURIComponent(this.event_id())}`
    );

    back() {
        this.router.navigate(['/home']);
    }
}
