import { FetchBackend, type HttpBackend, type HttpEvent, type HttpRequest } from '@angular/common/http';
import { DOCUMENT, inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import { apiTarget } from './api-target.server';

/**
 * SSR 中の自サイトの `/api` への要求を、公開 URL を経由せずバックエンドに直接送る。
 * 送信の直前に URL を置き換えるため、ブラウザーに引き継ぐ取得結果のキーには影響しない。
 */
@Injectable()
export class ServerApiBackend implements HttpBackend {
  private readonly backend = inject(FetchBackend);
  private readonly origin = inject(DOCUMENT).location.origin;

  handle(request: HttpRequest<unknown>): Observable<HttpEvent<unknown>> {
    const { origin, pathname, search } = new URL(request.url, this.origin);
    const isApi = origin === this.origin && pathname.startsWith('/api/');
    return this.backend.handle(isApi ? request.clone({ url: apiTarget() + pathname + search }) : request);
  }
}
