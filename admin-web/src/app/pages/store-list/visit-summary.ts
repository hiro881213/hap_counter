import { DatePipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { visitItems } from './post-avatars';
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
  protected readonly items = computed(() => visitItems(this.summary()?.counts));
}
