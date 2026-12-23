import { DatePipe, DecimalPipe, PercentPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, effect, type ElementRef, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';
import { AutoAnimateDirective } from '../../shared/auto-animate';
import { ChartComponent } from '../../shared/chart/chart';
import { stackedBarOptions } from '../../shared/chart/chart-options';
import { postAvatars } from '../store-list/post-avatars';
import { PostAvatarComponent } from '../store-list/post-avatar';
import { type HappingBar, happingBarsUrl } from '../store-list/store-record';
import { weekday } from './store-visit-summary';
import { dateCategory, visitorColors } from './visit-chart';
import {
  dailyVisitors,
  filterVisitors,
  type StoreVisitor,
  visitDateLabels,
  visitorOverview,
  type VisitorOrder,
  type VisitorType,
  visitorTypeCounts,
} from './store-visitors';

interface StoreDetail {
  store?: HappingBar;
  /** 店舗を表示できない間に、店舗名の代わりに表示する文言 */
  message: string;
}

/** 取得に失敗したときは items を null にする。 */
interface StoreVisitors {
  items: readonly StoreVisitor[] | null;
}

/** グラフに表示する日数 */
const chartDays = 14;

@Component({
  selector: 'app-store-visitor-detail',
  imports: [
    AutoAnimateDirective,
    ChartComponent,
    DatePipe,
    DecimalPipe,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatInputModule,
    PercentPipe,
    PostAvatarComponent,
    RouterLink,
  ],
  templateUrl: './store-visitor-detail.html',
  styleUrl: './store-visitor-detail.scss',
})
export class StoreVisitorDetailComponent {
  private readonly http = inject(HttpClient);
  private readonly storeId = inject(ActivatedRoute).paramMap.pipe(
    map(params => params.get('id')),
    distinctUntilChanged(),
  );

  protected readonly weekday = weekday;
  protected readonly detail = toSignal(this.storeId.pipe(switchMap(id => this.loadStore(id))));
  /** 店舗情報の応答を待たずに取得する。取得中は undefined にする。 */
  protected readonly visitors = toSignal(this.storeId.pipe(switchMap(id => this.loadVisitors(id))));

  protected readonly keyword = signal('');
  protected readonly type = signal<VisitorType | 'ALL'>('ALL');
  protected readonly order = signal<VisitorOrder>('LATEST');

  private readonly items = computed(() => this.visitors()?.items ?? []);
  protected readonly overview = computed(() => visitorOverview(this.items()));
  protected readonly typeCounts = computed(() => visitorTypeCounts(this.items()));
  /** 狭い画面で、一覧とグラフのどちらを表示するか。広い画面では両方を並べる。 */
  protected readonly view = signal<'LIST' | 'CHART'>('LIST');
  protected readonly chart = computed(() => {
    const { dates, series } = dailyVisitors(this.items(), chartDays);
    if (!dates.length) return null;
    return stackedBarOptions({
      categories: dates.map(dateCategory),
      series: series.map(({ type, values }) => ({
        name: postAvatars[type].label,
        color: visitorColors[type],
        values,
      })),
      unit: '人',
    });
  });
  protected readonly rows = computed(() =>
    filterVisitors(this.items(), { keyword: this.keyword(), type: this.type(), order: this.order() }).map(visitor => ({
      ...visitor,
      dates: visitDateLabels(visitor.visitDates),
    })),
  );

  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  constructor() {
    // 絞り込みや並び順を変えたら、一覧の先頭から表示し直す。
    effect(() => {
      this.rows();
      const scroller = this.scroller();
      if (scroller) scroller.nativeElement.scrollTop = 0;
    });
  }

  protected clearFilter(): void {
    this.keyword.set('');
    this.type.set('ALL');
  }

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
      startWith(undefined),
    );
  }
}
