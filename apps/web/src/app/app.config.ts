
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
            return inject(AuthService).loadSession();
        }),
    ],
};