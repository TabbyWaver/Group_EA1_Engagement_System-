
import { ApplicationConfig, provideBrowserGlobalErrorListeners, inject, PLATFORM_ID, provideAppInitializer } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { of } from 'rxjs';
import { AuthService } from './services/auth.service';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { provideHttpClient } from '@angular/common/http';

export const appConfig: ApplicationConfig = {
    providers: [
        provideBrowserGlobalErrorListeners(),
        provideRouter(routes),
        provideHttpClient(),        
        provideAppInitializer(() => {
            // Skip during Angular's server-side build step; there's no session there
            if (!isPlatformBrowser(inject(PLATFORM_ID))) return of(null);
            return inject(AuthService).loadSession();
        }),
    ],
};