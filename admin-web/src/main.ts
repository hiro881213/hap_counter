import { provideHttpClient } from '@angular/common/http';
import { bootstrapApplication } from '@angular/platform-browser';
import { PreloadAllModules, provideRouter, withPreloading } from '@angular/router';
import { AdminAppComponent } from './app/admin-app';
import { adminRoutes } from './app/admin.routes';

bootstrapApplication(AdminAppComponent, {
  // 開いた画面を先に表示し、ほかの画面は移動に備えて裏で読み込む。
  providers: [provideHttpClient(), provideRouter(adminRoutes, withPreloading(PreloadAllModules))],
}).catch(error => console.error(error));
