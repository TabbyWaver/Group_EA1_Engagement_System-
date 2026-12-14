import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Home } from './home';

describe('Home', () => {
  it('fetches events once and shows the empty state when no events are available', async () => {
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideRouter([]), provideHttpClientTesting()],
    }).compileComponents();

    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
    http.expectOne({ method: 'GET', url: '/api/events' }).flush([]);
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('0 events');
    expect(fixture.nativeElement.textContent).toContain('No events yet');
    http.verify();
  });

  it('renders both the count badge and event links from a single request', async () => {
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideRouter([]), provideHttpClientTesting()],
    }).compileComponents();

    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
    http.expectOne({ method: 'GET', url: '/api/events' }).flush([
      { id: '1', name: 'Product Demo Day', date_and_time: 'Saturday 14 November 2026', permissions: 'edit' },
    ]);
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('1 event');
    expect(fixture.nativeElement.textContent).toContain('Product Demo Day');
    const link = fixture.nativeElement.querySelector('app-list a') as HTMLAnchorElement | null;
    expect(link?.getAttribute('href')).toBe('/event/1');
    http.verify();
  });
});
