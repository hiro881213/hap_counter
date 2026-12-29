import { provideHttpClient, withFetch } from '@angular/common/http';
import type { ApplicationConfig } from '@angular/core';
import { provideClientHydration } from '@angular/platform-browser';
import { provideRouter, RouteReuseStrategy } from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    // サーバーは端末の種類によらず Material Design で描画するため、iPhone でも表示が切り替わらないようそろえる。
    provideIonicAngular({ mode: 'md' }),
    provideRouter(routes),
    provideHttpClient(withFetch()),
    // SSR で取得した API の結果をブラウザーに引き継ぎ、二重に取得しない。
    provideClientHydration(),
  ],
};
