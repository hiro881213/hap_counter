import { AsyncPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { happingBarsUrl, type HappingBar } from './store-record';

@Component({
  selector: 'app-store-bbs-detail',
  imports: [AsyncPipe, RouterLink],
  styleUrl: './store-bbs-detail.scss',
  template: `
    <main>
      <header class="page-header">
        <a class="back-link" routerLink="/stores" aria-label="店舗一覧に戻る">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none"
            stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M19 12H5m7-7-7 7 7 7" />
          </svg>
        </a>
        <h1>店舗BBS解析詳細</h1>
      </header>
      @if (result | async; as detail) {
        @if (detail.store; as store) {
          <h2 class="store-name">{{ store.name }}</h2>
        } @else {
          <p role="status">{{ detail.message }}</p>
        }
      }
    </main>
  `,
})
export class StoreBbsDetailComponent {
  private readonly http = inject(HttpClient);
  protected readonly result = inject(ActivatedRoute).paramMap.pipe(
    map((params) => params.get('id')),
    switchMap((storeId) => this.http.get<readonly HappingBar[]>(happingBarsUrl).pipe(
      map((stores) => ({
        store: stores.find((store) => store.id === storeId),
        message: '店舗が見つかりません。',
      })),
      catchError(() => of({ store: undefined, message: '店舗情報を取得できませんでした。' })),
      startWith({ store: undefined, message: '店舗情報を読み込んでいます。' }),
    )),
  );
}
