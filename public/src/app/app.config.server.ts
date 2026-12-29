import { HttpBackend } from '@angular/common/http';
import { type ApplicationConfig, mergeApplicationConfig } from '@angular/core';
import { provideServerRendering, RenderMode, withRoutes } from '@angular/ssr';
import { ServerApiBackend } from './api-backend.server';
import { appConfig } from './app.config';
import { provideIonicServerRendering } from './ionic-hydration.server';

const serverOnlyConfig: ApplicationConfig = {
  providers: [
    provideServerRendering(withRoutes([{ path: '**', renderMode: RenderMode.Server }])),
    provideIonicServerRendering(),
    ServerApiBackend,
    { provide: HttpBackend, useExisting: ServerApiBackend },
  ],
};

export const serverConfig = mergeApplicationConfig(appConfig, serverOnlyConfig);
