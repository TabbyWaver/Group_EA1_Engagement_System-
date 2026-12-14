import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { readFileSync } from 'node:fs';
import { Login } from './login';

describe('Login', () => {
  let component: Login;
  let fixture: ComponentFixture<Login>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [provideRouter([]), provideHttpClientTesting()],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('renders login errors as an accessible alert with explicit high-contrast styling', () => {
    component.email = 'user@example.com';
    component.password = 'wrong';
    component.onSubmit();
    http.expectOne({ method: 'POST', url: '/api/auth/login' }).flush(
      { error: 'Invalid credentials' },
      { status: 401, statusText: 'Unauthorized' }
    );
    fixture.detectChanges();

    const alert = fixture.nativeElement.querySelector('.login-card [role="alert"]') as HTMLElement | null;
    expect(alert?.textContent?.trim()).toBe('Invalid email or password');

    const css = readFileSync('src/app/pages/login/login.css', 'utf8');
    expect(css).toMatch(/\.login-card\s+(?:p|\.login-error)\s*\{[^}]*color:\s*#b91c1c/i);
  });
});
