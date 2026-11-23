import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './guards/auth.guard';


import { Login } from './pages/login/login';
import { Home } from './pages/home/home';
import { Editor } from './pages/editor/editor';
import { ResetPassword } from './pages/reset-password/reset-password';
import { Lost } from './pages/lost/lost';

export const routes: Routes = [
    { path: '', redirectTo: 'login', pathMatch: 'full' },
    { path: 'login', component: Login, canActivate: [guestGuard] },
    { path: 'resetPassword', component: ResetPassword, canActivate: [guestGuard] },
    { path: 'home', component: Home, canActivate: [authGuard] },
    { path: 'editor', loadComponent: () => import('./pages/editor/editor').then(m => m.Editor), canActivate: [authGuard] },
    { path: 'event/:name', loadComponent: () => import('./pages/event/event').then(m => m.Event), canActivate: [authGuard] }, // lazy load cos three js is HUUUUGGGGEEEE
    { path: 'demo-occupancy', loadComponent: () => import('./pages/occupancy-demo/demo').then(m => m.OccupancyDemo) },
    { path: 'lost', component: Lost },
    { path: '**', redirectTo: 'lost' },
];
