import { FetchBackend, type HttpBackend, type HttpEvent, type HttpRequest } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import { apiTarget } from './api-target.server';

/**
 * SSR 中の `/api` への要求を、公開 URL を経由せずバックエンドに直接送る。
 * 送信の直前に URL を置き換えるため、ブラウザーに引き継ぐ取得結果のキーには影響しない。
 */
@Injectable()
export class ServerApiBackend implements HttpBackend {
  private readonly backend = inject(FetchBackend);

  handle(request: HttpRequest<unknown>): Observable<HttpEvent<unknown>> {
    const { pathname } = new URL(request.url, 'http://localhost');
    return this.backend.handle(
      pathname.startsWith('/api/') ? request.clone({ url: new URL(pathname, apiTarget()).href }) : request,
    );
  }
}
