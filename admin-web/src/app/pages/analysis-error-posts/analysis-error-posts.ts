import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DATE_LOCALE, provideNativeDateAdapter } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of, tap } from 'rxjs';
import { AdminListComponent } from '../../shared/admin-list/admin-list';
import { createAdminListState, type AdminListViewState } from '../../shared/admin-list/admin-list-state';
import { loadLocations } from '../../shared/location-catalog';
import { currentPostDate } from '../../shared/post-date';
import { RegionToggleComponent } from '../../shared/region-toggle/region-toggle';
import { buildStoreLocations, type StoreLocations } from '../store-list/store-locations';
import { isStoreRegion, loadStoreRegion, regionOf } from '../store-list/store-region';
import { loadAnalysisErrorPosts } from './analysis-error-post';

@Component({
  selector: 'app-analysis-error-posts',
  imports: [
    AdminListComponent,
    DatePipe,
    MatButtonModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatInputModule,
    RegionToggleComponent,
    RouterLink,
  ],
  templateUrl: './analysis-error-posts.html',
  styleUrl: './analysis-error-posts.scss',
  providers: [provideNativeDateAdapter(), { provide: MAT_DATE_LOCALE, useValue: 'ja-JP' }],
})
export class AnalysisErrorPostsComponent {
  private readonly http = inject(HttpClient);
  private readonly storeLocations = signal<StoreLocations | null>(null);
  /** 店舗一覧と同じく、直前に選んだ地方を初期選択にする。 */
  protected readonly region = signal(loadStoreRegion());
  protected readonly postDate = signal(currentPostDate());
  /** 一覧に表示している投稿日付。日付を選び直しても「表示」を押すまでは変わらない。 */
  private readonly shownDate = signal(this.postDate());

  // 「表示」を押したときの投稿日付で取得する。地方の判定に使う場所マスタは、取得できなくても投稿は表示する。
  protected readonly list = createAdminListState(() => {
    const date = this.postDate();
    return forkJoin({
      posts: loadAnalysisErrorPosts(this.http, date),
      locations: loadLocations(this.http).pipe(
        map(buildStoreLocations),
        catchError(() => of(null)),
      ),
    }).pipe(
      tap(({ locations }) => {
        this.storeLocations.set(locations);
        this.shownDate.set(date);
      }),
      map(({ posts }) => posts),
    );
  });

  // 店舗一覧と同じく、選んだ地方の店舗の投稿だけを表示し、地方が分からない店舗の投稿はどちらでも表示する。
  protected readonly regionPosts = computed(() => {
    const posts = this.list.records();
    if (!posts) return posts;
    const locations = this.storeLocations();
    return posts.filter(post => {
      const storeRegion = regionOf(locations, post.storeLocationId);
      return !isStoreRegion(storeRegion) || storeRegion === this.region();
    });
  });
  protected readonly regionList: AdminListViewState = { ...this.list, records: this.regionPosts };
  protected readonly emptyMessage = computed(
    () => `${this.shownDate().toLocaleDateString('ja-JP')}の${this.region()}の解析エラー投稿はありません。`,
  );
}
