import { Component, inject, type Signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, type MatDialogRef } from '@angular/material/dialog';
import { AnalysisStepComponent, type AnalysisStepState } from './analysis-step';

export interface AnalysisProgressStep {
  name: string;
  state: AnalysisStepState;
  /** false の場合は、状態をアイコンだけで示す。 */
  showState?: boolean;
}

export interface AnalysisProgressData {
  title: string;
  steps: Signal<readonly AnalysisProgressStep[]>;
}

// 最後のチェックのアニメーションが見えるよう、完了後もダイアログを少しの間残す。
const progressCloseDelay = 700;

/** BBS解析の進行を、1行に1つの処理として画面中央に表示する。 */
@Component({
  selector: 'app-analysis-progress-dialog',
  imports: [AnalysisStepComponent, MatDialogModule],
  styleUrl: './analysis-progress-dialog.scss',
  template: `
    <mat-dialog-content class="analysis-progress">
      <span class="analysis-progress-title" id="bbs-analysis-progress-label" [title]="data.title">{{
        data.title
      }}</span>
      <div class="analysis-progress-steps" role="status">
        @for (step of data.steps(); track $index) {
          <app-analysis-step [name]="step.name" [state]="step.state" [showState]="step.showState ?? true" />
        }
      </div>
    </mat-dialog-content>
  `,
})
export class AnalysisProgressDialogComponent {
  protected readonly data = inject<AnalysisProgressData>(MAT_DIALOG_DATA);
}

export function openAnalysisProgress(dialog: MatDialog, data: AnalysisProgressData): MatDialogRef<unknown> {
  return dialog.open(AnalysisProgressDialogComponent, {
    ariaLabelledBy: 'bbs-analysis-progress-label',
    data,
    maxWidth: 'calc(100vw - 2rem)',
    autoFocus: 'dialog',
    disableClose: true,
  });
}

/** 最後まで進んだ場合は結果のアイコンを見せてから閉じ、中断した場合はすぐに閉じる。 */
export function closeAnalysisProgress(dialogRef: MatDialogRef<unknown>, completed: boolean): void {
  if (completed) setTimeout(() => dialogRef.close(), progressCloseDelay);
  else dialogRef.close();
}
