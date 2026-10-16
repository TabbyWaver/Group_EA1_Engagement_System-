import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { catchError, of, tap } from 'rxjs';

export interface User {
    id: number;
    email: string;
    name: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
    private http = inject(HttpClient);
    readonly user = signal<User | null>(null);

    loadSession() {
        return this.http.get<User>('/api/auth/me').pipe(
            tap(user => this.user.set(user)),
            catchError(() => {
                this.user.set(null);
                return of(null);
            })
        );
    }

    login(email: string, password: string) {
        return this.http
            .post<User>('/api/auth/login', { email, password })
            .pipe(tap(user => this.user.set(user)));
    }

    logout() {
        return this.http
            .post('/api/auth/logout', {})
            .pipe(tap(() => this.user.set(null)));
    }
}
