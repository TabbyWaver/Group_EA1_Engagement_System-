import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './guards/auth.guard';

import { Login } from './pages/login/login';
import { Home } from './pages/home/home';
import { Editor } from './pages/editor/editor';
import { Event } from './pages/event/event';
import { OccupancyDemo } from './pages/occupancy-demo/demo';
import { ResetPassword } from './pages/reset-password/reset-password';
import { Lost } from './pages/lost/lost';

export const routes: Routes = [
    { path: '', redirectTo: 'login', pathMatch: 'full' },
    { path: 'login', component: Login, canActivate: [guestGuard] },
    { path: 'resetPassword', component: ResetPassword, canActivate: [guestGuard] },
    { path: 'home', component: Home, canActivate: [authGuard] },
    { path: 'editor', component: Editor, canActivate: [authGuard] },
    { path: 'event/:name', component: Event, canActivate: [authGuard] }, // lazy load cos three js is HUUUUGGGGEEEE
    { path: 'demo-occupancy/:name', component: OccupancyDemo, canActivate: [authGuard] },
    { path: 'lost', component: Lost },
    { path: '**', redirectTo: 'lost' },
];
