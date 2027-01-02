import { BbsHtmlViewerComponent } from './bbs-html-viewer';
import { AsyncPipe, DatePipe, formatDate } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal, type Signal, type WritableSignal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatDialog } from '@angular/material/dialog';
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
  forkJoin,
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
import { ListUndoButtonComponent } from '../../shared/admin-list/list-undo-button';
import { AutoAnimateDirective } from '../../shared/auto-animate';
import { provideJapaneseDateAdapter } from '../../shared/date-adapter';
import { currentPostDate } from '../../shared/post-date';
import { Toast } from '../../shared/toast';
import { closeAnalysisProgress, openAnalysisProgress } from './analysis-progress-dialog';
import { analyzeBbs, analyzeVisitors, type BbsAnalysisRange } from './bbs-analysis-api';
import { confirmPostDeletions, deleteBbsPost } from './bbs-post-deletion';
import { saveBbsVisit } from './bbs-visit-api';
import { type AnalysisStepState } from './analysis-step';
import { AnalysisStatusComponent, analysisStatusLabels } from './analysis-status';
import { PostAvatarComponent } from './post-avatar';
import { toDate, VisitEditor } from './visit-editor';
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
  /** 一括保存で削除する設定と、その削除の状態。失敗した投稿は削除設定のまま残し、やり直せるようにする。 */
  deletion: WritableSignal<'none' | 'marked' | 'deleting' | 'deleted' | 'failed'>;
};

interface PostList {
  readonly items: readonly EditablePost[];
  readonly edited: Signal<readonly EditablePost[]>;
  /** 削除設定した投稿。 */
  readonly deletions: Signal<readonly EditablePost[]>;
  readonly deleting: Signal<boolean>;
  /** 来店情報の保存中、または投稿の削除中か。 */
  readonly saving: Signal<boolean>;
  readonly failed: boolean;
}

function createPostList(items: readonly EditablePost[], failed = false): PostList {
  const deleting = computed(() => items.some(post => post.deletion() === 'deleting'));
  return {
    items,
    edited: computed(() => items.filter(post => post.editor.edited())),
    deletions: computed(() => items.filter(post => post.deletion() !== 'none')),
    deleting,
    saving: computed(() => deleting() || items.some(post => post.editor.saving())),
    failed,
  };
}

interface StoreBbsDetail extends AnalysisResult {
  store: HappingBar | undefined;
  message: string;
  loadFailed: boolean;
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
    AsyncPipe,
    AutoAnimateDirective,
    BbsHtmlViewerComponent,
    DatePipe,
    ExcludedAuthorsComponent,
    ListDeleteButtonComponent,
    ListUndoButtonComponent,
    MatButtonModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatRadioModule,
    MatSlideToggleModule,
    MatTooltipModule,
    PostAvatarComponent,
    RouterLink,
    VisitCountsComponent,
    VisitSummaryComponent,
  ],
  providers: [provideJapaneseDateAdapter()],
  styleUrl: './store-bbs-detail.scss',
  templateUrl: './store-bbs-detail.html',
})
export class StoreBbsDetailComponent {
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
  private readonly actions = new Subject<DetailAction>();
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(Toast);
  private readonly reloadPosts = new Subject<void>();
  private readonly reloadVisitSummary = new Subject<void>();
  private readonly deletedPost = new Subject<BbsPost['id']>();

  private loadPosts(storeId: string | null, initialDate: Date) {
    return this.reloadPosts.pipe(
      startWith(undefined),
      switchMap(() => {
        const search = this.displayed() ?? { date: initialDate, dateType: 'POSTED' };
        const date = formatDate(search.date, 'yyyy-MM-dd', 'en-US');
        const dateType = search.dateType;
        const visitDate = dateType === 'VISITED' ? date : undefined;
        const posts = this.http
          .get<BbsPost[]>(`${happingBarsUrl}/${storeId}/posts`, { params: { date, dateType } })
          .pipe(
            map(items =>
              items.map((post): EditablePost => ({
                ...post,
                analysisStatus: signal(post.analysisStatus),
                deletion: signal('none'),
                // 来店情報がないイベントへの返信は、イベントの来店日を初期値にする。
                editor: new VisitEditor(post.visits, {
                  preferredDate: visitDate,
                  defaultDate: post.eventDate ? toDate(post.eventDate) : null,
                }),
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
          map(([loaded]) => createPostList(loaded.filter(post => !deletedIds.has(post.id)))),
          catchError(() => of(createPostList([], true))),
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

  /** 来店年月日を入力済みの編集中の投稿か、削除設定した投稿があれば、一括保存できる。 */
  protected canSave({ edited, deletions }: PostList): boolean {
    return deletions().length > 0 || edited().some(({ editor }) => editor.date());
  }

  /** 削除設定と取り消しを切り替える。一括保存するまでは削除しない。 */
  protected toggleDeleted({ deletion }: EditablePost): void {
    deletion.update(state => (state === 'none' ? 'marked' : 'none'));
  }

  /**
   * 編集中の投稿の来店情報を保存し、削除設定した投稿を削除する。削除する投稿があるときだけ確認する。
   * 来店年月日が未入力の投稿は保存せず、編集中のまま残す。
   */
  protected saveAll(storeId: string, list: PostList, detail: StoreBbsDetail): void {
    const deletions = list.deletions();
    const registrations = list.edited().flatMap(post => {
      const visit = post.editor.value();
      return visit ? [{ post, visit }] : [];
    });
    const save = () =>
      this.save(storeId, registrations, deletions, () => {
        // 一覧の投稿をすべて削除した場合は、保存済みの投稿が残っているかを確認し直す。
        if (list.items.every(post => post.deletion() === 'deleted')) this.refresh(detail);
      });
    if (!deletions.length) {
      save();
      return;
    }
    confirmPostDeletions(this.dialog, deletions.length, registrations.length)
      .pipe(filter(confirmed => !!confirmed))
      .subscribe(save);
  }

  /** 1件失敗しても残りは処理し、失敗した投稿だけをやり直せるようにする。画面を離れても、始めた処理は最後まで行う。 */
  private save(
    storeId: string,
    registrations: readonly { post: EditablePost; visit: BbsVisit }[],
    deletions: readonly EditablePost[],
    completed: () => void,
  ): void {
    const saves = registrations.map(({ post: { id, editor, analysisStatus }, visit }) => {
      editor.state.set('saving');
      return saveBbsVisit(this.http, storeId, id, visit).pipe(
        tap(saved => {
          if (saved) {
            editor.markSaved(visit);
            analysisStatus.set('MANUAL');
          } else editor.state.set('failed');
        }),
      );
    });
    const deletes = deletions.map(({ id, deletion }) => {
      deletion.set('deleting');
      return deleteBbsPost(this.http, storeId, id).pipe(
        tap(deleted => {
          deletion.set(deleted ? 'deleted' : 'failed');
          if (deleted) this.deletedPost.next(id);
        }),
      );
    });
    forkJoin([...saves, ...deletes]).subscribe(results => {
      completed();
      if (results.some(Boolean)) this.reloadVisitSummary.next();
      const action = registrations.length ? '保存' : '削除';
      if (results.every(Boolean)) this.toast.success(action);
      else this.toast.failure(action);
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
    const dialogRef = openAnalysisProgress(this.dialog, {
      title: storeName,
      steps: computed(() => [
        { name: 'BBS解析', state: this.progress().bbs },
        { name: '人数解析', state: this.progress().visitors },
      ]),
    });
    this.running.set(true);
    const target: BbsAnalysisRange =
      range === 'POST_NO'
        ? { untilSavedPost: true }
        : { targetDate: formatDate(this.analysisDate(), 'yyyy-MM-dd', 'en-US') };

    return analyzeBbs(this.http, { storeId, skipRecentSuccess, ...target }).pipe(
      map(response => ({ runFailed: false, skipped: response === null, html: response?.html ?? '' })),
      catchError(error =>
        of({
          runFailed: true,
          skipped: false,
          html: typeof error.error?.html === 'string' ? error.error.html : '',
        }),
      ),
      // BBS解析がスキップ・失敗でも、未解析の投稿が残っていれば人数を数える。
      switchMap(result => {
        const bbs = result.runFailed ? 'failed' : result.skipped ? 'skipped' : 'done';
        this.progress.set({ bbs, visitors: 'running' });
        return analyzeVisitors(this.http).pipe(
          tap(visitors => {
            this.progress.set({ bbs, visitors });
            this.reloadPosts.next();
          }),
          switchMap(() => this.loadStore(storeId, result)),
        );
      }),
      tap(() => {
        completed = true;
        this.notifyResult(this.progress());
      }),
      finalize(() => {
        this.running.set(false);
        closeAnalysisProgress(dialogRef, completed);
      }),
    );
  }

  private notifyResult({ bbs, visitors }: AnalysisProgress): void {
    if (bbs === 'failed') this.toast.failure(visitors === 'failed' ? 'BBS解析と人数解析' : 'BBS解析');
    else if (visitors === 'failed') this.toast.failure('人数解析');
    else if (bbs === 'skipped') this.toast.skipped('BBS解析');
    else this.toast.success('BBS解析');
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
