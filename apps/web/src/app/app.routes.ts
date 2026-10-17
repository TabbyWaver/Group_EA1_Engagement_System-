import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './guards/auth.guard';


import { Login } from './pages/login/login';
import { Home } from './pages/home/home';
import { ResetPassword } from './pages/reset-password/reset-password';
import { Lost } from './pages/lost/lost';

export const routes: Routes = [
    { path: '', redirectTo: 'login', pathMatch: 'full' },
    { path: 'login', component: Login, canActivate: [guestGuard] },
    { path: 'resetPassword', component: ResetPassword, canActivate: [guestGuard] },
    { path: 'home', loadComponent: () => import('./pages/home/home').then(m => m.Home), canActivate: [authGuard] }, // lazy load cos three js is HUUUUGGGGEEEE
    { path: 'lost', component: Lost },
    { path: '**', redirectTo: 'lost' },
];