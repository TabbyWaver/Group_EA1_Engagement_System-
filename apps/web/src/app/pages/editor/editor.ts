import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { CommonModule } from '@angular/common';

@Component({
    imports: [CommonModule],
    selector: 'app-editor',
    templateUrl: './editor.html',
    styleUrl: './editor.css',
})
export class Editor {
    auth = inject(AuthService);
    private router = inject(Router);

    back() {
        this.router.navigate(['/home']);
    }

    logout() {
        this.auth.logout().subscribe(() => this.router.navigate(['/login']));
    }
}
