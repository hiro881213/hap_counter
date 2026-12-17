import { BbsHtmlViewerComponent } from './bbs-html-viewer';
import { AsyncPipe, DatePipe, formatDate } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import {
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
  type TemplateRef,
  viewChild,
  type WritableSignal,
} from '@angular/core';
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
import { AnalysisStepComponent, type AnalysisStepState } from './analysis-step';
import { AnalysisStatusComponent, analysisStatusLabels } from './analysis-status';
import { postAvatars } from './post-avatars';
import { VisitEditor } from './visit-editor';
import { VisitCountsComponent } from './visit-counts';
import { VisitSummaryComponent, type VisitSummary } from './visit-summary';
import { ExcludedAuthorsComponent } from './excluded-authors';
import { happingBarsUrl, type BbsPost, type BbsPostDateType, type BbsVisit, type HappingBar } from './store-record';

interface AnalysisResult {
  runFailed: boolean;
  skipped: boolean;
  html: string;
}

const initialAnalysis: AnalysisResult = { runFailed: false, skipped: false, html: '' };

interface AnalysisProgress {
  bbs: AnalysisStepState;
  visitors: AnalysisStepState;
}

// 最後のチェックのアニメーションが見えるよう、完了後もダイアログを少しの間残す。
const progressCloseDelay = 700;

type AnalysisRange = 'DATE' | 'POST_NO';

interface AnalyzeAction {
  type: 'analyze';
  storeName: string;
  skipRecentSuccess: boolean;
  range: AnalysisRange;
}

type DetailAction = { type: 'refresh'; result: AnalysisResult } | AnalyzeAction;

type EditablePost = Omit<BbsPost, 'analysisStatus'> & {
  editor: VisitEditor;
  analysisStatus: WritableSignal<BbsPost['analysisStatus']>;
};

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
    AnalysisStatusComponent,
    AnalysisStepComponent,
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
    VisitSummaryComponent,
  ],
  providers: [provideNativeDateAdapter(), { provide: MAT_DATE_LOCALE, useValue: 'ja-JP' }],
  styleUrl: './store-bbs-detail.scss',
  templateUrl: './store-bbs-detail.html',
})
export class StoreBbsDetailComponent {
  protected readonly avatars = postAvatars;
  protected readonly postAnalysisLabels = { AUTO_AI: 'AI', AUTO_RULE: '自動', MANUAL: '手動', ERROR: 'エラー' };
  protected readonly statusLabels = analysisStatusLabels;
  /** 画面で選んだ解析範囲。未選択なら、保存済みの投稿の有無に応じた初期値を使う。 */
  protected readonly selectedRange = signal<AnalysisRange | null>(null);
  protected readonly analysisDate = signal(currentPostDate());
  protected readonly searchDate = signal(currentPostDate());
  protected readonly dateType = signal<BbsPostDateType>('POSTED');
  protected readonly displayed = signal<{ date: Date; dateType: BbsPostDateType } | null>(null);
  protected readonly running = signal(false);
  protected readonly progress = signal<AnalysisProgress>({ bbs: 'pending', visitors: 'pending' });
  protected readonly deleteState = signal<'idle' | 'deleting' | 'failed'>('idle');
  private readonly destroyRef = inject(DestroyRef);
  private readonly actions = new Subject<DetailAction>();
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(Toast);
  private readonly progressDialog = viewChild.required<TemplateRef<unknown>>('progressDialog');
  private readonly reloadPosts = new Subject<void>();
  private readonly reloadVisitSummary = new Subject<void>();
  private readonly deletedPost = new Subject<BbsPost['id']>();

  private postsUrl(storeId: string | null): string {
    return `${happingBarsUrl}/${storeId}/posts`;
  }

  private loadPosts(storeId: string | null, initialDate: Date) {
    return this.reloadPosts.pipe(
      startWith(undefined),
      switchMap(() => {
        if (this.deleteState() === 'failed') this.deleteState.set('idle');
        const search = this.displayed() ?? { date: initialDate, dateType: 'POSTED' };
        const date = formatDate(search.date, 'yyyy-MM-dd', 'en-US');
        const dateType = search.dateType;
        const visitDate = dateType === 'VISITED' ? date : undefined;
        const posts = this.http.get<BbsPost[]>(this.postsUrl(storeId), { params: { date, dateType } }).pipe(
          map(items =>
            items.map(post => ({
              ...post,
              analysisStatus: signal(post.analysisStatus),
              editor: new VisitEditor(post.visits, visitDate),
            })),
          ),
        );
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

  // 検索する日付の種類にかかわらず、表示中の日付を来店日として店舗全体を集計する。
  private loadVisitSummary(storeId: string | null, initialDate: Date) {
    return merge(this.reloadPosts, this.reloadVisitSummary).pipe(
      startWith(undefined),
      switchMap(() => {
        const visitDate = formatDate(this.displayed()?.date ?? initialDate, 'yyyy-MM-dd', 'en-US');
        return this.http
          .get<BbsVisit>(`${happingBarsUrl}/${storeId}/visit-summary`, { params: { date: visitDate } })
          .pipe(
            map((counts): VisitSummary => ({ visitDate, counts })),
            catchError(() => of<VisitSummary>({ visitDate, counts: null })),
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

  protected saveVisit(storeId: string, { id, editor, analysisStatus }: EditablePost): void {
    const visit = editor.value();
    if (!visit || editor.saving()) return;
    editor.state.set('saving');
    this.http
      .put<void>(`${this.postsUrl(storeId)}/${id}/visits`, visit)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          editor.markSaved(visit);
          analysisStatus.set('MANUAL');
          this.reloadVisitSummary.next();
          this.toast.success('保存');
        },
        error: () => {
          editor.state.set('failed');
          this.toast.failure('保存');
        },
      });
  }

  /** 一覧の最後の投稿を削除する場合は、保存済みの投稿が残っているかを確認し直すため detail を渡す。 */
  protected deletePost(storeId: string, post: EditablePost, detail: StoreBbsDetail | null): void {
    confirmDelete(this.dialog, {
      title: '投稿を削除',
      name: [`No.${post.internalNo} ${post.authorName}`, post.title].filter(Boolean).join(' ／ '),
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
          if (detail) this.refresh(detail);
          this.reloadVisitSummary.next();
          this.toast.success('削除');
        },
        error: () => {
          this.deleteState.set('failed');
          this.toast.failure('削除');
        },
      });
  }

  protected showPosts(): void {
    this.displayed.set({ date: this.searchDate(), dateType: this.dateType() });
    this.reloadPosts.next();
  }

  protected readonly result = inject(ActivatedRoute).paramMap.pipe(
    map(params => params.get('id')),
    distinctUntilChanged(),
    switchMap(storeId => {
      const initialDate = currentPostDate();
      this.selectedRange.set(null);
      this.analysisDate.set(initialDate);
      this.searchDate.set(initialDate);
      this.dateType.set('POSTED');
      this.displayed.set(null);
      const posts = this.loadPosts(storeId, initialDate);
      const visitSummary = this.loadVisitSummary(storeId, initialDate);
      return this.actions.pipe(
        startWith({ type: 'refresh', result: initialAnalysis } as const),
        filter(() => !this.running()),
        switchMap(action =>
          action.type === 'analyze' ? this.executeAnalysis(storeId, action) : this.loadStore(storeId, action.result),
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
        map(detail => ({ ...detail, posts, visitSummary })),
      );
    }),
  );

  protected refresh({ runFailed, html }: StoreBbsDetail): void {
    this.actions.next({ type: 'refresh', result: { runFailed, html, skipped: false } });
  }

  protected runManually(storeName: string, skipRecentSuccess: boolean, range: AnalysisRange): void {
    this.actions.next({ type: 'analyze', storeName, skipRecentSuccess, range });
  }

  private executeAnalysis(storeId: string | null, { storeName, skipRecentSuccess, range }: AnalyzeAction) {
    this.progress.set({ bbs: 'running', visitors: 'pending' });
    let completed = false;
    const dialogRef = this.dialog.open(this.progressDialog(), {
      ariaLabelledBy: 'bbs-analysis-progress-label',
      data: storeName,
      maxWidth: 'calc(100vw - 2rem)',
      autoFocus: 'dialog',
      disableClose: true,
    });
    this.running.set(true);
    const target =
      range === 'POST_NO'
        ? { untilSavedPost: true }
        : { targetDate: formatDate(this.analysisDate(), 'yyyy-MM-dd', 'en-US') };

    return this.http
      .post<{ html: string } | null>(
        '/batch-api/analyze-bbs',
        { storeId, skipRecentSuccess, ...target },
        { timeout: 35_000 },
      )
      .pipe(
        map(response => ({ runFailed: false, skipped: response === null, html: response?.html ?? '' })),
        catchError(error =>
          of({
            runFailed: true,
            skipped: false,
            html: typeof error.error?.html === 'string' ? error.error.html : '',
          }),
        ),
        // BBS解析がスキップ・失敗でも、未解析の投稿が残っていれば人数を数える。
        tap(({ runFailed, skipped }) =>
          this.progress.set({ bbs: runFailed ? 'failed' : skipped ? 'skipped' : 'done', visitors: 'running' }),
        ),
        switchMap(result =>
          this.analyzeVisitors().pipe(
            tap(failed => {
              this.progress.update(({ bbs }) => ({ bbs, visitors: failed ? 'failed' : 'done' }));
              this.reloadPosts.next();
            }),
            switchMap(visitorsFailed =>
              this.loadStore(storeId, result).pipe(map(detail => ({ detail, visitorsFailed }))),
            ),
          ),
        ),
        tap(({ detail: { runFailed, skipped }, visitorsFailed }) => {
          completed = true;
          if (runFailed) this.toast.failure(visitorsFailed ? 'BBS解析と人数解析' : 'BBS解析');
          else if (visitorsFailed) this.toast.failure('人数解析');
          else if (skipped) this.toast.skipped('BBS解析');
          else this.toast.success('BBS解析');
        }),
        map(({ detail }) => detail),
        finalize(() => {
          this.running.set(false);
          if (completed) setTimeout(() => dialogRef.close(), progressCloseDelay);
          else dialogRef.close();
        }),
      );
  }

  /** 店舗を区別せず、未解析の全投稿の人数を数える。失敗したかどうかを返す。 */
  private analyzeVisitors() {
    return this.http.post<void>('/batch-api/analyze-visitors', {}, { timeout: 35_000 }).pipe(
      map(() => false),
      catchError(() => of(true)),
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
