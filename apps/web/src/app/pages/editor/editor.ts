import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';



@Component({
    imports: [CommonModule, RouterLink],
    selector: 'app-editor',
    templateUrl: './editor.html',
    styleUrl: './editor.css',
})
export class Editor {
    auth = inject(AuthService);
    private router = inject(Router);

    logout() {
        this.auth.logout().subscribe(() => this.router.navigate(['/login']));
    }
}
