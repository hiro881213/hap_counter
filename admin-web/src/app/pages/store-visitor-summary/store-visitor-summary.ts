import { DatePipe, DecimalPipe, NgTemplateOutlet, PercentPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { catchError, finalize, forkJoin, map, of, tap } from 'rxjs';
import { AdminListComponent } from '../../shared/admin-list/admin-list';
import { createAdminListState, type AdminListViewState } from '../../shared/admin-list/admin-list-state';
import { ListDetailLinkComponent } from '../../shared/admin-list/list-detail-link';
import { AutoAnimateDirective } from '../../shared/auto-animate';
import { ChartComponent } from '../../shared/chart/chart';
import { RegionToggleComponent } from '../../shared/region-toggle/region-toggle';
import { Toast } from '../../shared/toast';
import { closeAnalysisProgress, openAnalysisProgress } from '../store-list/analysis-progress-dialog';
import type { AnalysisStepState } from '../store-list/analysis-step';
import { visitGroups, type VisitGroupCounts } from '../store-list/post-avatars';
import { loadStoreLocations, storesInRegion, type StoreLocations } from '../store-list/store-locations';
import { type HappingBar, happingBarsUrl } from '../store-list/store-record';
import { loadStoreRegion } from '../store-list/store-region';
import { aggregateVisits, loadVisitSummaries, summaryDates, weekday } from './store-visit-summary';
import { dateCategory, visitBarOptions } from './visit-chart';
import { averageVisits, maleRatio, sumVisits, visitCell, visitTotal } from './visit-totals';

const noVisitors: VisitGroupCounts = { maleCount: 0, femaleCount: 0, unknownGenderCount: 0 };

@Component({
  selector: 'app-store-visitor-summary',
  imports: [
    AdminListComponent,
    AutoAnimateDirective,
    ChartComponent,
    DatePipe,
    DecimalPipe,
    ListDetailLinkComponent,
    MatButtonModule,
    MatButtonToggleModule,
    MatTooltipModule,
    NgTemplateOutlet,
    PercentPipe,
    RegionToggleComponent,
    RouterLink,
  ],
  templateUrl: './store-visitor-summary.html',
  styleUrl: './store-visitor-summary.scss',
})
export class StoreVisitorSummaryComponent {
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(Toast);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly aggregating = signal(false);
  private readonly storeLocations = signal<StoreLocations | null>(null);
  /** 店舗ID→来店日→男性・女性・不明の来店人数 */
  private readonly visits = signal<ReadonlyMap<string, ReadonlyMap<string, VisitGroupCounts>>>(new Map());
  protected readonly dates = signal<readonly string[]>([]);
  protected readonly weekday = weekday;
  protected readonly visitGroups = visitGroups;
  /** 店舗一覧と同じく、直前に選んだ地方を初期選択にする。 */
  protected readonly region = signal(loadStoreRegion());
  protected readonly view = signal<'TABLE' | 'CHART'>('TABLE');

  private readonly list = createAdminListState(() => {
    const dates = summaryDates();
    return forkJoin({
      stores: this.http.get<readonly HappingBar[]>(happingBarsUrl),
      locations: loadStoreLocations(this.http),
      summaries: loadVisitSummaries(this.http, dates),
    }).pipe(
      tap(({ locations, summaries }) => {
        const visits = new Map<string, Map<string, VisitGroupCounts>>();
        for (const summary of summaries) {
          const byDate = visits.get(summary.storeId) ?? new Map<string, VisitGroupCounts>();
          visits.set(summary.storeId, byDate.set(summary.visitDate, summary));
        }
        this.dates.set(dates);
        this.storeLocations.set(locations);
        this.visits.set(visits);
      }),
      map(({ stores }) => stores),
    );
  });

  /** 選んだ地方の店舗を店舗一覧と同じ順に並べ、日付ごとの人数を付ける。集計がない日は0人とする。 */
  private readonly storeCounts = computed(() => {
    const stores = this.list.records();
    if (!stores) return null;
    return storesInRegion(stores, this.storeLocations(), this.region()).map(({ id, name }) => {
      const visits = this.visits().get(id);
      return { id, name, counts: this.dates().map(date => visits?.get(date) ?? noVisitors) };
    });
  });

  /** 日付ごとの人数と、その平均を並べる。表示中の店舗と日付の中で最も多い人数を、背景の濃さの基準にする。 */
  protected readonly rows = computed(() => {
    const stores = this.storeCounts();
    if (!stores) return null;
    const dates = this.dates();
    const busiest = Math.max(...stores.flatMap(({ counts }) => counts.map(visitTotal)));
    return stores.map(({ id, name, counts }) => ({
      id,
      name,
      cells: [
        ...dates.map((date, index) => ({
          key: date,
          ...visitCell(counts[index]),
          digits: '1.0-0',
          heat: busiest ? visitTotal(counts[index]) / busiest : 0,
        })),
        { key: 'average', ...visitCell(averageVisits(counts)), digits: '1.1-1', heat: null },
      ],
    }));
  });

  /** 一覧の上に表示する、選んだ地方の全店舗を合わせた7日間の概要。一覧を表示しない間は null にする。 */
  protected readonly overview = computed(() => {
    const stores = this.storeCounts();
    if (!stores?.length || this.list.busy() || this.list.loadFailed()) return null;
    const dates = this.dates();
    const days = dates.map((date, index) => ({
      date,
      total: visitTotal(sumVisits(stores.map(({ counts }) => counts[index]))),
    }));
    const counts = sumVisits(stores.flatMap(store => store.counts));
    const total = visitTotal(counts);
    return {
      from: dates[0],
      to: dates[dates.length - 1],
      storeCount: stores.length,
      total,
      average: total / dates.length,
      busiest: total ? days.reduce((max, day) => (day.total > max.total ? day : max)) : null,
      maleRatio: maleRatio(counts.maleCount, counts.femaleCount),
      unknownCount: counts.unknownGenderCount,
    };
  });
  /** 表示中の地方の、日ごとの推移と、7日間の合計が多い順に並べた店舗ごとの比較。 */
  protected readonly charts = computed(() => {
    const stores = this.storeCounts() ?? [];
    const byStore = stores
      .map(({ name, counts }) => ({ category: { name }, counts: sumVisits(counts) }))
      .sort((a, b) => visitTotal(b.counts) - visitTotal(a.counts));
    return {
      daily: visitBarOptions(
        this.dates().map((date, index) => ({
          category: dateCategory(date),
          counts: sumVisits(stores.map(({ counts }) => counts[index])),
        })),
      ),
      stores: visitBarOptions(byStore, true),
      storeCount: byStore.length,
    };
  });
  protected readonly regionList: AdminListViewState = { ...this.list, records: this.rows };

  /** 今日を除く、前日までの7日間を、表示中の地方の店舗だけまとめて集計し直し、結果を一覧に反映する。 */
  protected aggregate(): void {
    const storeIds = this.rows()?.map(({ id }) => id);
    if (this.aggregating() || !storeIds?.length) return;

    const state = signal<AnalysisStepState>('running');
    this.aggregating.set(true);
    const dialogRef = openAnalysisProgress(this.dialog, {
      title: '一括集計',
      steps: computed(() => [{ name: '来店者集計', state: state() }]),
    });
    let completed = false;

    aggregateVisits(this.http, summaryDates(), storeIds)
      .pipe(
        map(() => 'done' as const),
        catchError(() => of('failed' as const)),
        tap(result => {
          state.set(result);
          completed = true;
        }),
        finalize(() => {
          this.aggregating.set(false);
          closeAnalysisProgress(dialogRef, completed);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(result => {
        if (result === 'failed') {
          this.toast.failure('一括集計');
          return;
        }
        this.toast.success('一括集計');
        this.list.reload();
      });
  }
}
