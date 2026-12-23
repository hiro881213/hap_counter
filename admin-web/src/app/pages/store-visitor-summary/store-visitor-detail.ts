import { AsyncPipe, DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';
import type { components } from '../../../../../api-types/schema';
import { PostAvatarComponent } from '../store-list/post-avatar';
import { type HappingBar, happingBarsUrl } from '../store-list/store-record';

type StoreVisitor = Readonly<components['schemas']['StoreVisitorInfo']>;

interface StoreDetail {
  store?: HappingBar;
  /** 店舗を表示できない間に、店舗名の代わりに表示する文言 */
  message: string;
}

/** 取得に失敗したときは items を null にする。 */
interface StoreVisitors {
  items: readonly StoreVisitor[] | null;
}

@Component({
  selector: 'app-store-visitor-detail',
  imports: [AsyncPipe, DatePipe, PostAvatarComponent, RouterLink],
  templateUrl: './store-visitor-detail.html',
  styleUrl: './store-visitor-detail.scss',
})
export class StoreVisitorDetailComponent {
  private readonly http = inject(HttpClient);

  protected readonly detail = inject(ActivatedRoute).paramMap.pipe(
    map(params => params.get('id')),
    distinctUntilChanged(),
    switchMap(storeId => {
      const visitors = this.loadVisitors(storeId);
      return this.loadStore(storeId).pipe(map(detail => ({ ...detail, visitors })));
    }),
  );

  private loadStore(storeId: string | null) {
    return this.http.get<readonly HappingBar[]>(happingBarsUrl).pipe(
      map((stores): StoreDetail => ({
        store: stores.find(store => store.id === storeId),
        message: '店舗が見つかりません。',
      })),
      catchError(() => of<StoreDetail>({ message: '店舗情報を取得できませんでした。' })),
      startWith<StoreDetail>({ message: '店舗情報を読み込んでいます。' }),
    );
  }

  private loadVisitors(storeId: string | null) {
    return this.http.get<readonly StoreVisitor[]>(`${happingBarsUrl}/${storeId}/visitors`).pipe(
      map((items): StoreVisitors => ({ items })),
      catchError(() => of<StoreVisitors>({ items: null })),
    );
  }
}
