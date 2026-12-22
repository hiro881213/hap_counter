import { inject, Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';

export type ToastAction = '保存' | '削除' | 'BBS解析' | '人数解析' | 'BBS解析と人数解析' | '一括BBS解析' | '一括集計';

@Injectable({ providedIn: 'root' })
export class Toast {
  private readonly snackBar = inject(MatSnackBar);

  success(action: ToastAction): void {
    this.open(`${action}に成功しました`, 'success-toast');
  }

  failure(action: ToastAction): void {
    this.open(`${action}に失敗しました`, 'error-toast');
  }

  skipped(action: ToastAction): void {
    this.open(`${action}をスキップしました`, 'success-toast');
  }

  private open(message: string, panelClass: string): void {
    this.snackBar.open(message, undefined, { duration: 3000, verticalPosition: 'top', panelClass });
  }
}
