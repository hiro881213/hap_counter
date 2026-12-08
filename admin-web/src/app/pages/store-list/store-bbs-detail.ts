import { AsyncPipe, DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { happingBarsUrl, type HappingBar } from './store-record';

const manualRunStatuses = ['SUCCESS', 'ERROR', 'RUNNING'] as const;

@Component({
  selector: 'app-store-bbs-detail',
  imports: [AsyncPipe, DatePipe, MatButtonModule, MatTooltipModule, RouterLink],
  styleUrl: './store-bbs-detail.scss',
  templateUrl: './store-bbs-detail.html',
})
export class StoreBbsDetailComponent {
  protected readonly statusLabels = { SUCCESS: '成功', ERROR: '失敗', PENDING: '未実行', RUNNING: '処理中' };
  protected readonly manualRun = signal<{
    storeId: string;
    status: (typeof manualRunStatuses)[number];
    executedAt: string;
  } | null>(null);
  private readonly http = inject(HttpClient);
  protected readonly result = inject(ActivatedRoute).paramMap.pipe(
    map((params) => params.get('id')),
    switchMap((storeId) => this.http.get<readonly HappingBar[]>(happingBarsUrl).pipe(
      map((stores) => ({
        store: stores.find((store) => store.id === storeId),
        message: '店舗が見つかりません。',
      })),
      catchError(() => of({ store: undefined, message: '店舗情報を取得できませんでした。' })),
      startWith({ store: undefined, message: '店舗情報を読み込んでいます。' }),
    )),
  );

  protected runManually(storeId: string): void {
    const previous = this.manualRun();
    const previousIndex = previous?.storeId === storeId ? manualRunStatuses.indexOf(previous.status) : -1;
    this.manualRun.set({
      storeId,
      status: manualRunStatuses[(previousIndex + 1) % manualRunStatuses.length],
      executedAt: new Date().toISOString(),
    });
  }
}
