import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './guards/auth.guard';


import { Login } from './pages/login/login';
import { Home } from './pages/home/home';
import { Lost } from './pages/lost/lost';

export const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  { path: 'login', component: Login, canActivate: [guestGuard] },
  { path: 'home', component: Home, canActivate: [authGuard] },
  { path: 'lost', component: Lost },
  { path: '**', redirectTo: 'lost' },
];