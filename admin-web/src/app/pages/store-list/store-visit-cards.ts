import { DatePipe } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { RouterLink } from '@angular/router';
import { noVisitors, visitTotal } from '../store-visitor-summary/visit-totals';
import { visitGroups, type VisitGroupCounts } from './post-avatars';
import type { HappingBar } from './store-record';

/** 店舗ID→来店人数。来店情報がない店舗は含まれない。 */
export type StoreVisits = ReadonlyMap<string, VisitGroupCounts>;

/** 店舗ごとの今日の男女の人数を、1画面で見比べられるように小さなカードで並べる。 */
@Component({
  selector: 'app-store-visit-cards',
  imports: [DatePipe, MatCheckboxModule, RouterLink],
  templateUrl: './store-visit-cards.html',
  styleUrl: './store-visit-cards.scss',
})
export class StoreVisitCardsComponent {
  readonly stores = input.required<readonly HappingBar[]>();
  /** 取得中は undefined、取得に失敗したら null */
  readonly visits = input.required<StoreVisits | null | undefined>();
  readonly selectedIds = input.required<ReadonlySet<string>>();
  readonly allSelected = input(false);
  readonly someSelected = input(false);
  readonly selectStore = output<{ id: string; checked: boolean }>();
  readonly selectAll = output<boolean>();

  protected readonly selectable = computed(() => this.stores().some(store => store.hpBbsUrl));
  protected readonly cards = computed(() => {
    const visits = this.visits();
    return this.stores().map(store => {
      const counts = visits ? (visits.get(store.id) ?? noVisitors) : null;
      return {
        store,
        total: counts && visitTotal(counts),
        // 不明は人数があるときだけ表示する。
        groups: visitGroups
          .map(group => ({ ...group, count: counts?.[group.key] ?? null }))
          .filter(({ key, count }) => key !== 'unknownGenderCount' || count),
      };
    });
  });
}
