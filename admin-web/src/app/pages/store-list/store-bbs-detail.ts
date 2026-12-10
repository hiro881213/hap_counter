import { AsyncPipe, DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subject, catchError, exhaustMap, finalize, map, of, startWith, switchMap } from 'rxjs';
import { happingBarsUrl, type HappingBar } from './store-record';

@Component({
  selector: 'app-store-bbs-detail',
  imports: [AsyncPipe, DatePipe, MatButtonModule, MatTooltipModule, RouterLink],
  styleUrl: './store-bbs-detail.scss',
  templateUrl: './store-bbs-detail.html',
})
export class StoreBbsDetailComponent {
  protected readonly statusLabels = { SUCCESS: '成功', ERROR: '失敗', PENDING: '未実行' };
  protected readonly running = signal(false);
  private readonly manualRun = new Subject<boolean>();
  private readonly http = inject(HttpClient);
  protected readonly result = inject(ActivatedRoute).paramMap.pipe(
    map((params) => params.get('id')),
    switchMap((storeId) => this.manualRun.pipe(
      startWith(false),
      exhaustMap((run) => {
        if (run) this.running.set(true);
        const execution = run
          ? this.http.post<void>('/batch-api/analyze-bbs', { storeId }, { timeout: 35_000 }).pipe(
              map(() => false),
              catchError(() => of(true)),
            )
          : of(false);

        return execution.pipe(
          switchMap((runFailed) => this.http.get<readonly HappingBar[]>(happingBarsUrl).pipe(
            map((stores) => ({
              store: stores.find((store) => store.id === storeId),
              message: '店舗が見つかりません。',
              runFailed,
            })),
            catchError(() => of({ store: undefined, message: '店舗情報を取得できませんでした。', runFailed })),
          )),
          finalize(() => this.running.set(false)),
        );
      }),
      startWith({ store: undefined, message: '店舗情報を読み込んでいます。', runFailed: false }),
    )),
  );

  protected runManually(): void {
    this.manualRun.next(true);
  }
}
