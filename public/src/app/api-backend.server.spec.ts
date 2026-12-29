import { FetchBackend, HttpBackend, HttpClient, HttpResponse, provideHttpClient } from '@angular/common/http';
import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { afterEach, expect, it, vi } from 'vitest';
import { ServerApiBackend } from './api-backend.server';

afterEach(() => vi.unstubAllEnvs());

it.each([
  ['/api/test', 'http://backend:8080/api/test?date=2026-12-30'],
  ['https://example.com/api/test?page=2', 'http://backend:8080/api/test?page=2&date=2026-12-30'],
  ['https://other.example/api/test', 'https://other.example/api/test?date=2026-12-30'],
  ['/assets/data.json', '/assets/data.json?date=2026-12-30'],
])('SSR 中は自サイトの API だけをクエリごとバックエンドに送る: %s', (url, sent) => {
  vi.stubEnv('API_TARGET', 'http://backend:8080/');
  const handle = vi.fn().mockReturnValue(of(new HttpResponse()));
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      ServerApiBackend,
      { provide: HttpBackend, useExisting: ServerApiBackend },
      { provide: FetchBackend, useValue: { handle } },
      { provide: DOCUMENT, useValue: { location: { origin: 'https://example.com' } } },
    ],
  });

  TestBed.inject(HttpBackend);
  TestBed.inject(HttpClient)
    .get(url, { params: { date: '2026-12-30' } })
    .subscribe();
  expect(handle.mock.calls[0][0].urlWithParams).toBe(sent);
});
