import { Component, computed, input } from '@angular/core';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

export type AnalysisStepState = 'pending' | 'running' | 'done' | 'skipped' | 'failed';

const suffixes: Readonly<Record<AnalysisStepState, string>> = {
  pending: '',
  running: '中',
  done: '完了',
  skipped: 'スキップ',
  failed: '失敗',
};

/** 進行ダイアログの1行。実行前は円、実行中はスピナー、終了後は結果のアイコンを表示する。 */
@Component({
  selector: 'app-analysis-step',
  imports: [MatProgressSpinnerModule],
  host: { '[attr.data-state]': 'state()' },
  styleUrl: './analysis-step.scss',
  template: `
    @if (state() === 'running') {
      <mat-spinner [diameter]="28" [strokeWidth]="3" [aria-label]="name() + 'の進行状況'" />
    } @else {
      <svg aria-hidden="true" viewBox="0 0 28 28" width="28" height="28">
        <circle cx="14" cy="14" r="12.5" />
        @switch (state()) {
          @case ('failed') {
            <path pathLength="1" d="m10 10 8 8m0-8-8 8" />
          }
          @case ('pending') {}
          @default {
            <path pathLength="1" d="m8.5 14.5 4 4 7.5-8.5" />
          }
        }
      </svg>
    }
    @if (showState()) {
      <span class="step-label">{{ label() }}</span>
    } @else {
      <span class="step-label">{{ name() }}</span>
      <!-- 状態はアイコンで示し、読み上げにだけ文言を残す。 -->
      <span class="step-state">{{ suffix() }}</span>
    }
  `,
})
export class AnalysisStepComponent {
  readonly name = input.required<string>();
  readonly state = input.required<AnalysisStepState>();
  /** false の場合は、名前だけを表示する。 */
  readonly showState = input(true);
  protected readonly suffix = computed(() => suffixes[this.state()]);
  protected readonly label = computed(() => this.name() + this.suffix());
}
