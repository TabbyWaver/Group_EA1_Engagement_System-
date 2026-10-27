import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { Map } from '../../components/map/map';
import { List, ListItem } from '../../components/list/list';
import { HttpClient } from '@angular/common/http';

import { Observable } from 'rxjs';
import { OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { map } from 'rxjs/operators';
import { describe } from 'node:test';
import { color } from 'three/src/nodes/tsl/TSLCore.js';


interface Event {
    name: string;
    date: string;
    url: string;
}

@Component({
    imports: [List, CommonModule],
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
            map(events => events.map(e => ({ title: e.name, description: e.date, url: "/event/" + encodeURIComponent(e.name), colour: "red" })))
        );
    }

    logout() {
        this.auth.logout().subscribe(() => this.router.navigate(['/login']));
    }
}