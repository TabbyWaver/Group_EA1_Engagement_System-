import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { Map } from '../../components/map/map';

@Component({
    imports: [Map],
    selector: 'app-home',
    templateUrl: './home.html',
    styleUrl: './home.css',
})
export class Home {
    auth = inject(AuthService);
    private router = inject(Router);

    logout() {
        this.auth.logout().subscribe(() => this.router.navigate(['/login']));
    }
}