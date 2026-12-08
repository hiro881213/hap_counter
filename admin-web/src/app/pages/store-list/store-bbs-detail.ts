import { AsyncPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { happingBarsUrl, type HappingBar } from './store-list';

@Component({
  selector: 'app-store-bbs-detail',
  imports: [AsyncPipe, RouterLink],
  styleUrl: './store-bbs-detail.scss',
  template: `
    <main>
      <header class="page-header">
        <h1>店舗BBS解析詳細</h1>
        <a routerLink="/stores">店舗一覧に戻る</a>
      </header>
      @if (result | async; as detail) {
        @if (detail.store; as store) {
          <h2>{{ store.name }}</h2>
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
    switchMap((params) => this.http.get<readonly HappingBar[]>(happingBarsUrl).pipe(
      map((stores) => ({
        store: stores.find((store) => store.id === params.get('id')),
        message: '店舗が見つかりません。',
      })),
      catchError(() => of({ store: undefined, message: '店舗情報を取得できませんでした。' })),
      startWith({ store: undefined, message: '店舗情報を読み込んでいます。' }),
    )),
  );
}
