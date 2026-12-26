import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, map, type Observable, of } from 'rxjs';
import { ChartComponent } from '../../shared/chart/chart';
import { loadLocations } from '../../shared/location-catalog';
import { currentPostDate } from '../../shared/post-date';
import { loadAnalysisErrorPosts } from '../analysis-error-posts/analysis-error-post';
import { type HappingBar, happingBarsUrl } from '../store-list/store-record';
import { loadVisitSummaries, summaryDates } from '../store-visitor-summary/store-visit-summary';
import { errorPostOverview, locationOverview, storeOverview, visitOverview } from './home-overview';

@Component({
  selector: 'app-admin-home',
  imports: [ChartComponent, DatePipe, DecimalPipe, NgTemplateOutlet, RouterLink],
  templateUrl: './admin-home.html',
  styleUrl: './admin-home.scss',
})
export class AdminHomeComponent {
  private readonly http = inject(HttpClient);
  protected readonly today = currentPostDate();
  protected readonly dates = summaryDates();

  protected readonly visits = load(
    loadVisitSummaries(this.http, this.dates).pipe(map(summaries => visitOverview(this.dates, summaries))),
  );
  private readonly stores = load(this.http.get<readonly HappingBar[]>(happingBarsUrl).pipe(map(storeOverview)));
  private readonly errorPosts = load(loadAnalysisErrorPosts(this.http, this.today).pipe(map(errorPostOverview)));
  private readonly locations = load(loadLocations(this.http).pipe(map(locationOverview)));

  protected readonly menu = computed(() => [
    {
      title: '店舗一覧',
      url: '/stores',
      description: '店舗の追加・編集・削除と、BBS解析の実行',
      icon: 'M4 4h16l2 5a3 3 0 0 1-5 2 3 3 0 0 1-5 0 3 3 0 0 1-5 0 3 3 0 0 1-5-2zM5 12v8h14v-8m-9 8v-5h4v5',
      unit: '店舗',
      overview: this.stores(),
    },
    {
      title: '解析エラー投稿一覧',
      url: '/analysis-error-posts',
      description: 'BBS解析でエラーになった投稿の確認と修正',
      icon: 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4m0 4h.01',
      unit: '件',
      overview: this.errorPosts(),
    },
    {
      title: '場所マスタ',
      url: '/locations',
      description: '地方・都道府県・地区の追加・編集・削除',
      icon: 'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0zM14.5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
      unit: '地区',
      overview: this.locations(),
    },
    // 件数を表示しない画面では、unit と overview を省く。
    {
      title: 'DBテーブル管理',
      url: '/db-tables',
      description: 'データベースのテーブルの管理',
      icon: 'M4 6a8 3 0 0 1 16 0 8 3 0 0 1-16 0zM4 6v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
    },
  ]);
}

/** 1つの取得に失敗してもほかの数字と画面への移動は使えるよう、失敗は null、取得中は undefined で表す。 */
function load<T>(request: Observable<T>): Signal<T | null | undefined> {
  return toSignal(request.pipe(catchError(() => of(null))));
}
