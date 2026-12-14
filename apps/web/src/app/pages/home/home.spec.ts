import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Home } from './home';

describe('Home', () => {
  it('shows the empty state when no events are available', async () => {
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideRouter([]), provideHttpClientTesting()],
    }).compileComponents();

    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
    // The count and list each subscribe to events$.
    for (const request of http.match({ method: 'GET', url: '/api/events' })) {
      request.flush([]);
    }
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('No events yet');
    http.verify();
  });
});
