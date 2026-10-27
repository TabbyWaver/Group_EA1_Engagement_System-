import { Component, inject, input, effect } from '@angular/core';
import { Router } from '@angular/router';
import { Map } from '../../components/map/map';
import { HttpClient } from '@angular/common/http';

@Component({
    imports: [Map],
    selector: 'app-event',
    styleUrl: './event.css',
    templateUrl: './event.html',
})
export class Event {
    private router = inject(Router);

    name = input.required<string>();// pre decoded

    constructor() {
        effect(() => {
            const eventName = this.name();
            // load the event / update the three.js scene here
        });
    }

    back() {
        this.router.navigate(['/home']);
    }
}
