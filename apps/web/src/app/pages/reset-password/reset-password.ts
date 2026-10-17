import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';


@Component({
    imports: [FormsModule, RouterLink],
    selector: 'app-reset-password',
    styleUrl: './reset-password.css',
    templateUrl: './reset-password.html',
})
export class ResetPassword {
    private router = inject(Router);

    email = '';
    error = signal('');

    onSubmit() {
        this.router.navigate(['/login']);
    }
}
