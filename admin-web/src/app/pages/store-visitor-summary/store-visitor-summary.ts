import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { catchError, finalize, forkJoin, map, of, tap } from 'rxjs';
import { AdminListComponent } from '../../shared/admin-list/admin-list';
import { createAdminListState, type AdminListViewState } from '../../shared/admin-list/admin-list-state';
import { RegionToggleComponent } from '../../shared/region-toggle/region-toggle';
import { Toast } from '../../shared/toast';
import { closeAnalysisProgress, openAnalysisProgress } from '../store-list/analysis-progress-dialog';
import type { AnalysisStepState } from '../store-list/analysis-step';
import { visitItems, type VisitGroupCounts } from '../store-list/post-avatars';
import { loadStoreLocations, storesInRegion, type StoreLocations } from '../store-list/store-locations';
import { type HappingBar, happingBarsUrl } from '../store-list/store-record';
import { loadStoreRegion } from '../store-list/store-region';
import { aggregateVisits, loadVisitSummaries, summaryDates, weekday } from './store-visit-summary';

const noVisitors: VisitGroupCounts = { maleCount: 0, femaleCount: 0, unknownGenderCount: 0 };

@Component({
  selector: 'app-store-visitor-summary',
  imports: [AdminListComponent, DatePipe, DecimalPipe, MatButtonModule, RegionToggleComponent],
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
  /** 店舗一覧と同じく、直前に選んだ地方を初期選択にする。 */
  protected readonly region = signal(loadStoreRegion());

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

  /** 店舗一覧と同じ店舗を同じ順に並べ、日付ごとの人数とその平均を付ける。集計がない日は0人として平均に含める。 */
  protected readonly rows = computed(() => {
    const stores = this.list.records();
    if (!stores) return null;
    const dates = this.dates();
    return storesInRegion(stores, this.storeLocations(), this.region()).map(({ id, name }) => {
      const visits = this.visits().get(id);
      const counts = dates.map(date => visits?.get(date) ?? noVisitors);
      const average = (key: keyof VisitGroupCounts) =>
        counts.reduce((sum, count) => sum + count[key], 0) / dates.length;
      return {
        id,
        name,
        cells: [
          ...dates.map((date, index) => ({ key: date, items: visitItems(counts[index]), digits: '1.0-0' })),
          {
            key: 'average',
            items: visitItems({
              maleCount: average('maleCount'),
              femaleCount: average('femaleCount'),
              unknownGenderCount: average('unknownGenderCount'),
            }),
            digits: '1.1-1',
          },
        ],
      };
    });
  });
  protected readonly regionList: AdminListViewState = { ...this.list, records: this.rows };

  /** 今日を除く、前日までの7日間を全店舗まとめて集計し直し、結果を一覧に反映する。 */
  protected aggregate(): void {
    if (this.aggregating()) return;

    const state = signal<AnalysisStepState>('running');
    this.aggregating.set(true);
    const dialogRef = openAnalysisProgress(this.dialog, {
      title: '一括集計',
      steps: computed(() => [{ name: '来店者集計', state: state() }]),
    });
    let completed = false;

    aggregateVisits(this.http, summaryDates())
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
