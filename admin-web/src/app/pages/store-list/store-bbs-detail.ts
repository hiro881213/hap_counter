import { BbsHtmlViewerComponent } from './bbs-html-viewer';
import { AsyncPipe, DatePipe, formatDate } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal, type TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DATE_LOCALE, provideNativeDateAdapter } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatRadioModule } from '@angular/material/radio';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  Subject,
  catchError,
  combineLatest,
  distinctUntilChanged,
  filter,
  finalize,
  fromEvent,
  map,
  merge,
  of,
  scan,
  startWith,
  switchMap,
  tap,
} from 'rxjs';
import { ListDeleteButtonComponent } from '../../shared/admin-list/list-delete-button';
import { confirmDelete } from '../../shared/dialogs/delete-confirmation-dialog';
import { Toast } from '../../shared/toast';
import { postAvatars } from './post-avatars';
import { VisitEditor } from './visit-editor';
import { VisitCountsComponent } from './visit-counts';
import { ExcludedAuthorsComponent } from './excluded-authors';
import { happingBarsUrl, type BbsPost, type BbsPostDateType, type HappingBar } from './store-record';

interface AnalysisResult {
  runFailed: boolean;
  skipped: boolean;
  html: string;
}

const initialAnalysis: AnalysisResult = { runFailed: false, skipped: false, html: '' };

type DetailAction =
  { type: 'refresh'; result: AnalysisResult } | { type: 'analyze'; storeName: string; skipRecentSuccess: boolean };

interface StoreBbsDetail extends AnalysisResult {
  store: HappingBar | undefined;
  message: string;
  loadFailed: boolean;
}

// 投稿日付は日本時間の5:00に切り替わる。
function currentPostDate(): Date {
  const date = formatDate(Date.now() - 5 * 60 * 60 * 1000, 'yyyy-MM-dd', 'en-US', '+0900');
  return new Date(date + 'T00:00:00');
}

const loading: StoreBbsDetail = {
  store: undefined,
  message: '店舗情報を読み込んでいます。',
  ...initialAnalysis,
  loadFailed: false,
};

@Component({
  selector: 'app-store-bbs-detail',
  imports: [
    AsyncPipe,
    BbsHtmlViewerComponent,
    DatePipe,
    ExcludedAuthorsComponent,
    ListDeleteButtonComponent,
    MatButtonModule,
    MatDatepickerModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatRadioModule,
    MatSlideToggleModule,
    MatTooltipModule,
    RouterLink,
    VisitCountsComponent,
  ],
  providers: [provideNativeDateAdapter(), { provide: MAT_DATE_LOCALE, useValue: 'ja-JP' }],
  styleUrl: './store-bbs-detail.scss',
  templateUrl: './store-bbs-detail.html',
})
export class StoreBbsDetailComponent {
  protected readonly avatars = postAvatars;
  protected readonly statusLabels = { SUCCESS: '成功', ERROR: '失敗', PENDING: '未実行' };
  protected readonly postDate = signal(currentPostDate());
  protected readonly dateType = signal<BbsPostDateType>('POSTED');
  protected readonly displayedDate = signal<Date | null>(null);
  private readonly displayedDateType = signal<BbsPostDateType>('POSTED');
  protected readonly running = signal(false);
  protected readonly deleteState = signal<'idle' | 'deleting' | 'failed'>('idle');
  private readonly destroyRef = inject(DestroyRef);
  private readonly actions = new Subject<DetailAction>();
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(Toast);
  private readonly progressDialog = viewChild.required<TemplateRef<unknown>>('progressDialog');
  private readonly reloadPosts = new Subject<void>();
  private readonly deletedPost = new Subject<BbsPost['id']>();

  private postsUrl(storeId: string | null): string {
    return `${happingBarsUrl}/${storeId}/posts`;
  }

  private loadPosts(storeId: string | null, initialDate: Date) {
    return this.reloadPosts.pipe(
      startWith(undefined),
      switchMap(() => {
        if (this.deleteState() === 'failed') this.deleteState.set('idle');
        const date = formatDate(this.displayedDate() ?? initialDate, 'yyyy-MM-dd', 'en-US');
        const dateType = this.displayedDateType();
        const visitDate = dateType === 'VISITED' ? date : undefined;
        const posts = this.http
          .get<BbsPost[]>(this.postsUrl(storeId), { params: { date, dateType } })
          .pipe(map(items => items.map(post => ({ ...post, editor: new VisitEditor(post.visits, visitDate) }))));
        // 再取得中に削除が完了しても、遅れて届いた一覧に投稿を復活させない。
        const deletedIds = new Set<BbsPost['id']>();
        const deletions = this.deletedPost.pipe(
          tap(id => deletedIds.add(id)),
          startWith(null),
        );
        return combineLatest([posts, deletions]).pipe(
          map(([items]) => ({
            items: deletedIds.size ? items.filter(post => !deletedIds.has(post.id)) : items,
            saving: computed(() => items.some(post => post.editor.saving())),
            failed: false,
          })),
          catchError(() => of({ items: [], failed: true, saving: signal(false) })),
          startWith(null),
        );
      }),
    );
  }

  protected readonly viewportHeight = merge(fromEvent(window, 'scroll'), fromEvent(window, 'resize')).pipe(
    startWith(null),
    map(() => window.innerHeight),
  );

  protected visibleCenter(thread: HTMLElement, viewportHeight: number | null): number {
    const { top, bottom } = thread.getBoundingClientRect();
    const height = viewportHeight ?? window.innerHeight;
    if (bottom <= 0 || top >= height) return (bottom - top) / 2;
    const visibleTop = Math.max(0, top);
    const visibleBottom = Math.min(height, bottom);
    return (visibleTop + visibleBottom) / 2 - top;
  }

  protected saveVisit(storeId: string, postId: string, editor: VisitEditor): void {
    const visit = editor.value();
    if (!visit || editor.saving()) return;
    editor.state.set('saving');
    this.http
      .put<void>(`${this.postsUrl(storeId)}/${postId}/visits`, visit)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          editor.markSaved(visit);
          this.toast.success('保存');
        },
        error: () => {
          editor.state.set('failed');
          this.toast.failure('保存');
        },
      });
  }

  protected deletePost(storeId: string, post: BbsPost): void {
    confirmDelete(this.dialog, {
      title: '投稿を削除',
      name: `No.${post.internalNo} ${post.authorName} ／ ${post.title}`,
      description: 'この投稿に紐づく来店情報も削除されます。掲示板の元の投稿は残ります。',
    })
      .pipe(
        filter(confirmed => !!confirmed),
        switchMap(() => {
          this.deleteState.set('deleting');
          return this.http.delete<void>(`${this.postsUrl(storeId)}/${post.id}`);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.deleteState.set('idle');
          this.deletedPost.next(post.id);
          this.toast.success('削除');
        },
        error: () => {
          this.deleteState.set('failed');
          this.toast.failure('削除');
        },
      });
  }

  protected showPosts(): void {
    this.displayedDate.set(this.postDate());
    this.displayedDateType.set(this.dateType());
    this.reloadPosts.next();
  }

  protected readonly result = inject(ActivatedRoute).paramMap.pipe(
    map(params => params.get('id')),
    distinctUntilChanged(),
    switchMap(storeId => {
      const initialDate = currentPostDate();
      this.postDate.set(initialDate);
      this.displayedDate.set(null);
      this.dateType.set('POSTED');
      this.displayedDateType.set('POSTED');
      const posts = this.loadPosts(storeId, initialDate);
      return this.actions.pipe(
        startWith({ type: 'refresh', result: initialAnalysis } as const),
        filter(() => !this.running()),
        switchMap(action =>
          action.type === 'analyze'
            ? this.executeAnalysis(storeId, action.storeName, action.skipRecentSuccess)
            : this.loadStore(storeId, action.result),
        ),
        scan(
          (previous, next) => ({
            ...next,
            store: next.loadFailed ? previous.store : next.store,
            html: next.skipped ? previous.html : next.html,
          }),
          loading,
        ),
        startWith(loading),
        map(detail => ({ ...detail, posts })),
      );
    }),
  );

  protected refresh({ runFailed, html }: StoreBbsDetail): void {
    this.actions.next({ type: 'refresh', result: { runFailed, html, skipped: false } });
  }

  protected runManually(storeName: string, skipRecentSuccess: boolean): void {
    this.actions.next({ type: 'analyze', storeName, skipRecentSuccess });
  }

  private executeAnalysis(storeId: string | null, storeName: string, skipRecentSuccess: boolean) {
    const dialogRef = this.dialog.open(this.progressDialog(), {
      ariaLabelledBy: 'bbs-analysis-progress-label',
      data: storeName,
      maxWidth: 'calc(100vw - 2rem)',
      autoFocus: 'dialog',
      disableClose: true,
    });
    this.running.set(true);

    return this.http
      .post<{ html: string } | null>('/batch-api/analyze-bbs', { storeId, skipRecentSuccess }, { timeout: 35_000 })
      .pipe(
        map(response => ({ runFailed: false, skipped: response === null, html: response?.html ?? '' })),
        catchError(error =>
          of({
            runFailed: true,
            skipped: false,
            html: typeof error.error?.html === 'string' ? error.error.html : '',
          }),
        ),
        tap(() => this.reloadPosts.next()),
        switchMap(result => this.loadStore(storeId, result)),
        tap(({ runFailed, skipped }) => {
          if (runFailed) this.toast.failure('BBS解析');
          else if (!skipped) this.toast.success('BBS解析');
        }),
        finalize(() => {
          this.running.set(false);
          dialogRef.close();
        }),
      );
  }

  private loadStore(storeId: string | null, analysisResult: AnalysisResult) {
    return this.http.get<readonly HappingBar[]>(happingBarsUrl).pipe(
      map((stores): StoreBbsDetail => ({
        ...analysisResult,
        store: stores.find(store => store.id === storeId),
        message: '店舗が見つかりません。',
        loadFailed: false,
      })),
      catchError(() =>
        of({
          ...analysisResult,
          store: undefined,
          message: '店舗情報を取得できませんでした。',
          loadFailed: true,
        }),
      ),
    );
  }
}
