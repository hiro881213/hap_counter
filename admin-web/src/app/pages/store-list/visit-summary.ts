import { DatePipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { visitGroups } from './post-avatars';
import type { BbsVisit } from './store-record';

export interface VisitSummary {
  visitDate: string;
  /** 集計を取得できなかった場合は null */
  counts: BbsVisit | null;
}

@Component({
  selector: 'app-visit-summary',
  imports: [DatePipe],
  styleUrl: './visit-summary.scss',
  templateUrl: './visit-summary.html',
})
export class VisitSummaryComponent {
  /** 初回の取得が終わるまでは null */
  readonly summary = input.required<VisitSummary | null>();
  protected readonly items = computed(() => {
    const counts = this.summary()?.counts;
    const groups = visitGroups.map(group => ({ ...group, count: counts?.[group.key] }));
    const total = counts && groups.reduce((sum, group) => sum + (group.count ?? 0), 0);
    return [{ key: 'total', label: '合計', path: null, color: null, count: total }, ...groups];
  });
}
