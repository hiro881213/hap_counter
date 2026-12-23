import { DatePipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { ChartComponent } from '../../shared/chart/chart';
import { donutOptions } from '../../shared/chart/chart-options';
import { visitGroupColors } from '../store-visitor-summary/visit-chart';
import { visitGroups, visitItems } from './post-avatars';
import type { BbsVisit } from './store-record';

export interface VisitSummary {
  visitDate: string;
  /** 集計を取得できなかった場合は null */
  counts: BbsVisit | null;
}

@Component({
  selector: 'app-visit-summary',
  imports: [ChartComponent, DatePipe],
  styleUrl: './visit-summary.scss',
  templateUrl: './visit-summary.html',
})
export class VisitSummaryComponent {
  /** 初回の取得が終わるまでは null */
  readonly summary = input.required<VisitSummary | null>();
  protected readonly items = computed(() => visitItems(this.summary()?.counts));
  /** 男性・女性・不明の割合。来店者がいないときは null にする。 */
  protected readonly chart = computed(() => {
    const counts = this.summary()?.counts;
    if (!counts || !visitGroups.some(({ key }) => counts[key])) return null;
    return donutOptions(
      visitGroups.map(({ key, label }) => ({ name: label, color: visitGroupColors[key], value: counts[key] })),
      '人',
    );
  });
}
