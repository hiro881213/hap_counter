import { provideHttpClient } from '@angular/common/http';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { AdminAppComponent } from './app/admin-app';
import { adminRoutes } from './app/admin.routes';

bootstrapApplication(AdminAppComponent, {
  providers: [provideHttpClient(), provideRouter(adminRoutes)],
}).catch((error) => console.error(error));
