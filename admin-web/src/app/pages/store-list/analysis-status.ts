import { Component, input } from '@angular/core';
import type { HappingBar } from './store-record';

export type AnalysisStatus = NonNullable<HappingBar['bbsAnalyticsStatus']>;

export const analysisStatusLabels: Readonly<Record<AnalysisStatus, string>> = {
  SUCCESS: '成功',
  ERROR: '失敗',
  PENDING: '未実行',
};

@Component({
  selector: 'app-analysis-status',
  host: { class: 'analysis-status-icon', '[attr.data-status]': 'status()' },
  styleUrl: './analysis-status.scss',
  template: `
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <circle cx="12" cy="12" r="9" />
      @switch (status()) {
        @case ('SUCCESS') {
          <path d="m8 12 3 3 5-6" />
        }
        @case ('ERROR') {
          <path d="M12 7v6m0 4h.01" />
        }
        @case ('PENDING') {
          <path d="M8 12h8" />
        }
      }
    </svg>
    {{ labels[status()] }}
  `,
})
export class AnalysisStatusComponent {
  readonly status = input.required<AnalysisStatus>();
  protected readonly labels = analysisStatusLabels;
}
