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
  template: `
    <main>
      <header class="page-header">
        <a class="back-link" routerLink="/stores" aria-label="店舗一覧に戻る">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none"
            stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M19 12H5m7-7-7 7 7 7" />
          </svg>
        </a>
        <h1>店舗BBS解析詳細</h1>
      </header>
      @if (result | async; as detail) {
        @if (detail.store; as store) {
          @let run = manualRun();
          @let preview = run?.storeId === store.id ? run : null;
          @let status = preview?.status ?? store.bbsAnalyticsStatus ?? 'PENDING';
          @let executedAt = preview?.executedAt ?? store.bbsAnalyticsLastExecutedAt;
          <section class="store-summary" aria-labelledby="store-name">
            <h2 class="store-name" id="store-name">{{ store.name }}</h2>
            <div class="analysis-status">
              <span class="analysis-status-icon" role="img" tabindex="0"
                [class.analysis-success]="status === 'SUCCESS'" [class.analysis-error]="status === 'ERROR'"
                [class.analysis-running]="status === 'RUNNING'"
                [attr.aria-label]="statusLabels[status]" [matTooltip]="statusLabels[status]">
                <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18"
                  fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="9" [attr.stroke-dasharray]="status === 'RUNNING' ? '14 6' : null" />
                  @switch (status) {
                    @case ('SUCCESS') { <path d="m8 12 3 3 5-6" /> }
                    @case ('ERROR') { <path d="M12 7v6m0 4h.01" /> }
                    @case ('PENDING') { <path d="M8 12h8" /> }
                  }
                </svg>
                {{ statusLabels[status] }}
              </span>
              <div class="analysis-execution">
                <span>直近のBBS解析</span>
                @if (status !== 'PENDING' && executedAt) {
                  <time class="analysis-timestamp" [attr.datetime]="executedAt">
                    {{ executedAt | date:'yy/MM/dd HH:mm:ss':'+0900' }}
                  </time>
                } @else {
                  <span class="analysis-timestamp analysis-timestamp-empty">-</span>
                }
                <button mat-stroked-button type="button" class="manual-run-button" (click)="runManually(store.id)">
                  <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none"
                    stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
                    <path d="m9 5 11 7-11 7z" />
                  </svg>
                  BBS解析手動実行
                </button>
              </div>
            </div>
          </section>
        } @else {
          <p role="status">{{ detail.message }}</p>
        }
      }
    </main>
  `,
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
