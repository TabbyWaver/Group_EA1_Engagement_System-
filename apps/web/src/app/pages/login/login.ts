import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../services/auth.service';

@Component({
    imports: [FormsModule, RouterLink],
    selector: 'app-login',
    templateUrl: './login.html',
    styleUrl: './login.css',
})
export class Login {
    private auth = inject(AuthService);
    private router = inject(Router);
    email = '';
    password = '';
    error = signal('');

    onSubmit() {
        this.error.set('');
        this.auth.login(this.email, this.password).subscribe({
            next: () => this.router.navigate(['/home']),
            error: err => this.error.set(
                err.status === 401 ? 'Invalid email or password' : 'Something went wrong, please try again'
            ),
        });
    }
}