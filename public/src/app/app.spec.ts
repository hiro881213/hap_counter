import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { RESPONSE_INIT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideIonicAngular } from '@ionic/angular';
import { describe, expect, it } from 'vitest';
import { routes } from './app.routes';

describe('公開画面', () => {
  async function open(url: string, response: ResponseInit = {}) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideIonicAngular({ mode: 'md' }),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: RESPONSE_INIT, useValue: response },
      ],
    });
    const harness = await RouterTestingHarness.create(url);
    return { harness, page: harness.routeNativeElement!, http: TestBed.inject(HttpTestingController) };
  }

  it('ホームに API の結果を表示する', async () => {
    const { harness, page, http } = await open('/');
    const status = page.querySelector('[role="status"]')!;
    expect(status.textContent).toBe('読み込み中…');

    http.expectOne('/api/test').flush('TEST');
    harness.detectChanges();
    expect(status.textContent).toBe('TEST');
  });

  it('API に接続できない場合はその旨を表示する', async () => {
    const { harness, page, http } = await open('/');
    http.expectOne('/api/test').error(new ProgressEvent('error'));
    harness.detectChanges();
    expect(page.querySelector('[role="status"]')!.textContent).toBe('APIに接続できませんでした。');
  });

  it('存在しない URL ではホームへのリンクを表示し、SSR の応答を 404 にする', async () => {
    const response: ResponseInit = {};
    const { page } = await open('/missing', response);
    expect(page.querySelector('h1')!.textContent).toBe('ページが見つかりません');
    expect(page.querySelector('.page a')!.getAttribute('href')).toBe('/');
    expect(response.status).toBe(404);
  });
});
