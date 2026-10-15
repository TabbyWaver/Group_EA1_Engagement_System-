import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';

@Component({
  imports: [FormsModule],
  selector: 'app-login',
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login {
  private router = inject(Router);
  email = '';
  password = '';

  onSubmit() {
    // TODO: call your auth endpoint, then navigate on success
    this.router.navigate(['/home']);
  }
}