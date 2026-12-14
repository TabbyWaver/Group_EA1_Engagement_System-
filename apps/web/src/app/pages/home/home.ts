import { Component, inject } from '@angular/core';
import { AuthService } from '../../services/auth.service';
import { List, ListItem } from '../../components/list/list';
import { HttpClient } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';

import { Observable } from 'rxjs';
import { OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { map, shareReplay } from 'rxjs/operators';
import { describe } from 'node:test';
import { color } from 'three/src/nodes/tsl/TSLCore.js';


interface Event {
    id: string;
    name: string;
    date_and_time: string;
    permissions: string;
    url: string;
}

@Component({
    imports: [List, CommonModule, RouterLink],
    selector: 'app-home',
    templateUrl: './home.html',
    styleUrl: './home.css',
})
export class Home {
    auth = inject(AuthService);
    private router = inject(Router);

    private http = inject(HttpClient);

    events$: Observable<ListItem[]> | null = null;

    ngOnInit() {
        this.events$ = this.http.get<Event[]>('/api/events').pipe(
            map(events => events.map(e => ({ title: e.name, description: e.date_and_time, permissions: e.permissions, url: "/event/" + encodeURIComponent(e.id), colour: "red" }))),
            shareReplay({ bufferSize: 1, refCount: true })
        );
    }

    logout() {
        this.auth.logout().subscribe(() => this.router.navigate(['/login']));
    }
}
