import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { forkJoin, map, tap } from 'rxjs';
import { AdminListComponent } from '../../shared/admin-list/admin-list';
import { createAdminListState, type AdminListViewState } from '../../shared/admin-list/admin-list-state';
import { RegionToggleComponent } from '../../shared/region-toggle/region-toggle';
import { loadStoreLocations, storesInRegion, type StoreLocations } from '../store-list/store-locations';
import { type HappingBar, happingBarsUrl } from '../store-list/store-record';
import { loadStoreRegion } from '../store-list/store-region';
import { loadVisitSummaries, summaryDates, weekday } from './store-visit-summary';

@Component({
  selector: 'app-store-visitor-summary',
  imports: [AdminListComponent, DatePipe, DecimalPipe, RegionToggleComponent],
  templateUrl: './store-visitor-summary.html',
  styleUrl: './store-visitor-summary.scss',
})
export class StoreVisitorSummaryComponent {
  private readonly http = inject(HttpClient);
  private readonly storeLocations = signal<StoreLocations | null>(null);
  /** 店舗ID→来店日→来店人数の合計 */
  private readonly totals = signal<ReadonlyMap<string, ReadonlyMap<string, number>>>(new Map());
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
        const totals = new Map<string, Map<string, number>>();
        for (const { storeId, visitDate, maleCount, femaleCount, unknownGenderCount } of summaries) {
          const byDate = totals.get(storeId) ?? new Map<string, number>();
          totals.set(storeId, byDate.set(visitDate, maleCount + femaleCount + unknownGenderCount));
        }
        this.dates.set(dates);
        this.storeLocations.set(locations);
        this.totals.set(totals);
      }),
      map(({ stores }) => stores),
    );
  });

  /** 店舗一覧と同じ店舗を同じ順に並べ、日付ごとの人数とその平均を付ける。来店情報がない日は0人として平均に含める。 */
  protected readonly rows = computed(() => {
    const stores = this.list.records();
    if (!stores) return null;
    const dates = this.dates();
    return storesInRegion(stores, this.storeLocations(), this.region()).map(({ id, name }) => {
      const totals = this.totals().get(id);
      const counts = dates.map(date => ({ date, total: totals?.get(date) ?? 0 }));
      return { id, name, counts, average: counts.reduce((sum, { total }) => sum + total, 0) / dates.length };
    });
  });
  protected readonly regionList: AdminListViewState = { ...this.list, records: this.rows };
}
