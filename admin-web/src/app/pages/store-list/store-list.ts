import { DatePipe, PercentPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router, RouterLink } from '@angular/router';
import { catchError, finalize, forkJoin, map, of, type Subscription, switchMap, tap } from 'rxjs';
import { AdminListComponent } from '../../shared/admin-list/admin-list';
import { createAdminListState, type AdminListViewState } from '../../shared/admin-list/admin-list-state';
import { ListDeleteButtonComponent } from '../../shared/admin-list/list-delete-button';
import { ListEditButtonComponent } from '../../shared/admin-list/list-edit-button';
import { AutoAnimateDirective } from '../../shared/auto-animate';
import { confirmDelete } from '../../shared/dialogs/delete-confirmation-dialog';
import { currentPostDate } from '../../shared/post-date';
import { RegionToggleComponent } from '../../shared/region-toggle/region-toggle';
import { Toast } from '../../shared/toast';
import { loadLiveVisits } from '../store-visitor-summary/store-visit-summary';
import { femaleRatio, noVisitors, sumVisits, visitTotal } from '../store-visitor-summary/visit-totals';
import { closeAnalysisProgress, openAnalysisProgress, type AnalysisProgressStep } from './analysis-progress-dialog';
import { analyzeBbs, analyzeVisitors } from './bbs-analysis-api';
import type { AnalysisStepState } from './analysis-step';
import { AnalysisStatusComponent } from './analysis-status';
import { visitGroups, type VisitGroupCounts } from './post-avatars';
import { assignAvatarTones, storeInitial } from './store-avatar';
import { StoreDialogComponent, type StoreDialogData, type StoreDialogResult } from './store-dialog/store-dialog';
import { loadStoreLocations, storesInRegion, type StoreLocations } from './store-locations';
import { happingBarsUrl, type HappingBar } from './store-record';
import { loadStoreRegion } from './store-region';

@Component({
  selector: 'app-store-list',
  imports: [
    AdminListComponent,
    AnalysisStatusComponent,
    AutoAnimateDirective,
    DatePipe,
    ListDeleteButtonComponent,
    ListEditButtonComponent,
    MatButtonModule,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatTooltipModule,
    PercentPipe,
    RegionToggleComponent,
    RouterLink,
  ],
  templateUrl: './store-list.html',
  styleUrl: './store-list.scss',
})
export class StoreListComponent {
  protected readonly storeLinks = [
    { field: 'hpHomeUrl', label: 'HP' },
    { field: 'hpBbsUrl', label: 'BBS' },
  ] as const;

  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly toast = inject(Toast);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly bulkAnalyzing = signal(false);
  private readonly bulkProgress = signal<readonly AnalysisProgressStep[]>([]);
  protected readonly storeLocations = signal<StoreLocations | null>(null);
  protected readonly hasDistrict = computed(() => this.storeLocations()?.hasDistrict ?? null);
  /** LIST は店舗の管理用の一覧、VISITS は場所や日付の代わりに今日の男女の人数を並べた一覧。 */
  protected readonly view = signal<'LIST' | 'VISITS'>('LIST');
  /** 店舗ID→今日の来店人数。取得中は undefined、取得に失敗したら null にする。 */
  protected readonly visits = signal<ReadonlyMap<string, VisitGroupCounts> | null | undefined>(undefined);
  protected readonly visitDate = signal(currentPostDate());
  private visitsRequest?: Subscription;
  protected readonly list = createAdminListState(() => {
    // 一覧の更新や一括BBS解析の後は、表示中の人数も取得し直す。
    if (this.view() === 'VISITS') this.loadVisits();
    return forkJoin({
      bars: this.http.get<readonly HappingBar[]>(happingBarsUrl),
      locations: loadStoreLocations(this.http),
    }).pipe(
      tap(({ locations }) => this.storeLocations.set(locations)),
      map(({ bars }) => bars),
    );
  });

  // 選んだ地方の地区にある店舗だけを一覧に表示し、件数や選択の対象もその店舗に絞る。
  protected readonly region = signal(loadStoreRegion());
  // 人数の表示では、人数を取得できたら合計人数順に並べ替える。
  protected readonly regionRecords = computed(() => {
    const records = this.list.records();
    const stores = records && storesInRegion(records, this.storeLocations(), this.region());
    return stores && this.view() === 'VISITS' && this.visits() ? this.sortByVisitTotal(stores) : stores;
  });
  protected readonly regionList: AdminListViewState = { ...this.list, records: this.regionRecords };

  protected readonly visitsFailed = computed(() => this.view() === 'VISITS' && this.visits() === null);
  /** 人数の表示の、表示中の店舗を合わせた今日の人数。取得できていない間は counts を null にする。 */
  protected readonly visitOverview = computed(() => {
    if (this.view() !== 'VISITS' || this.list.busy()) return null;
    // BBS解析が無効な店舗は人数を数えていないため、合計にも含めない。
    const stores = this.regionRecords()?.filter(bar => bar.bbsAnalysisEnabled);
    if (!stores?.length) return null;
    const counts = this.visits() ? sumVisits(stores.map(({ id }) => this.storeVisits(id) ?? noVisitors)) : null;
    return { storeCount: stores.length, counts, total: counts && visitTotal(counts) };
  });

  /** 一覧の表示の、表示中の地方でBBS解析が有効な店舗の状況。一覧を表示しない間は null にする。 */
  protected readonly analysisOverview = computed(() => {
    const stores = this.regionRecords();
    if (this.view() !== 'LIST' || !stores?.length || this.list.busy()) return null;
    const enabled = stores.filter(bar => bar.bbsAnalysisEnabled);
    const countStatus = (status: HappingBar['bbsAnalyticsStatus']) =>
      enabled.filter(bar => bar.bbsAnalyticsStatus === status).length;
    return {
      total: stores.length,
      enabled: enabled.length,
      succeeded: countStatus('SUCCESS'),
      failed: countStatus('ERROR'),
      // 同じ形式の日時（ISO 8601、UTC）なので、文字列のまま比べる。
      lastExecutedAt: enabled
        .flatMap(bar => bar.bbsAnalyticsLastExecutedAt ?? [])
        .sort()
        .at(-1),
    };
  });

  // 頭文字アイコンの色は、表示中の店舗どうしで重ならないように決める。
  private readonly avatarTones = computed(() => assignAvatarTones(this.regionRecords() ?? []));
  protected readonly initial = storeInitial;
  protected readonly visitGroups = visitGroups;
  protected readonly visitTotal = visitTotal;
  protected readonly femaleRatio = femaleRatio;

  protected avatarTone(bar: HappingBar): number {
    return this.avatarTones().get(bar.id) ?? 0;
  }

  /** 地方は切り替えボタンで分かるため、選択中の地方の店舗は都道府県から表示する。 */
  protected placePath(locationId: string | null | undefined): readonly string[] | undefined {
    const path = locationId ? this.storeLocations()?.districtPaths.get(locationId) : undefined;
    return path?.[0] === this.region() ? path.slice(1) : path;
  }

  // BBS解析が有効でBBS URLがある店舗だけを選択でき、一覧の更新で消えた店舗や選択できなくなった店舗は選択から外す。
  private readonly checkedIds = signal<ReadonlySet<string>>(new Set());
  protected readonly selectableIds = computed(
    () =>
      new Set((this.regionRecords() ?? []).filter(bar => bar.bbsAnalysisEnabled && bar.hpBbsUrl).map(bar => bar.id)),
  );
  protected readonly selectedIds = computed(
    () => new Set([...this.selectableIds()].filter(id => this.checkedIds().has(id))),
  );
  protected readonly allSelected = computed(() => {
    const count = this.selectableIds().size;
    return count > 0 && this.selectedIds().size === count;
  });
  protected readonly someSelected = computed(() => this.selectedIds().size > 0 && !this.allSelected());

  protected selectView(view: 'LIST' | 'VISITS'): void {
    this.view.set(view);
    if (view === 'VISITS') this.loadVisits();
  }

  /** 来店情報がない店舗は0人とする。人数を取得できていない間は null を返す。 */
  protected storeVisits(id: string): VisitGroupCounts | null {
    const visits = this.visits();
    return visits ? (visits.get(id) ?? noVisitors) : null;
  }

  /** 今日の合計人数の多い順に並べる。同じ人数なら元の順を保ち、人数を数えていないBBS解析が無効な店舗は最後にする。 */
  private sortByVisitTotal(stores: readonly HappingBar[]): readonly HappingBar[] {
    const total = (bar: HappingBar) =>
      bar.bbsAnalysisEnabled ? visitTotal(this.storeVisits(bar.id) ?? noVisitors) : -1;
    return [...stores].sort((a, b) => total(b) - total(a));
  }

  private loadVisits(): void {
    // 先に始めた取得が後から終わっても、新しい人数を上書きしないようにする。
    this.visitsRequest?.unsubscribe();
    const date = currentPostDate();
    this.visitDate.set(date);
    this.visits.set(undefined);
    this.visitsRequest = loadLiveVisits(this.http, date)
      .pipe(
        map(visits => new Map(visits.map(visit => [visit.storeId, visit]))),
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(visits => this.visits.set(visits));
  }

  protected toggleStore(id: string, checked: boolean): void {
    const ids = new Set(this.selectedIds());
    if (checked) ids.add(id);
    else ids.delete(id);
    this.checkedIds.set(ids);
  }

  protected toggleAllStores(checked: boolean): void {
    this.checkedIds.set(checked ? this.selectableIds() : new Set());
  }

  /** 選択した店舗を並列に投稿Noまで解析し、1店舗以上成功したら人数を数える。 */
  protected runBulkAnalysis(): void {
    const stores = (this.regionRecords() ?? []).filter(bar => this.selectedIds().has(bar.id));
    if (!stores.length || this.bulkAnalyzing()) return;

    const visitorsIndex = stores.length;
    const setStep = (index: number, state: AnalysisStepState) =>
      this.bulkProgress.update(steps => steps.map((step, i) => (i === index ? { ...step, state } : step)));
    this.bulkProgress.set([
      ...stores.map(store => ({ name: store.name, state: 'running' as const, showState: false })),
      { name: '人数解析', state: 'pending' },
    ]);
    this.bulkAnalyzing.set(true);
    const dialogRef = openAnalysisProgress(this.dialog, {
      title: '一括BBS解析',
      steps: this.bulkProgress.asReadonly(),
    });
    let completed = false;

    forkJoin(
      stores.map((store, index) =>
        // 選んだ店舗は必ず解析するため、直近の成功によるスキップはしない。
        analyzeBbs(this.http, { storeId: store.id, skipRecentSuccess: false, untilSavedPost: true }).pipe(
          map((response): AnalysisStepState => (response === null ? 'skipped' : 'done')),
          catchError(() => of<AnalysisStepState>('failed')),
          tap(state => setStep(index, state)),
        ),
      ),
    )
      .pipe(
        switchMap(results => {
          if (!results.includes('done')) {
            setStep(visitorsIndex, 'skipped');
            return of({ results, visitors: 'skipped' as const });
          }
          setStep(visitorsIndex, 'running');
          return analyzeVisitors(this.http).pipe(
            tap(visitors => setStep(visitorsIndex, visitors)),
            map(visitors => ({ results, visitors })),
          );
        }),
        tap(() => (completed = true)),
        finalize(() => {
          this.bulkAnalyzing.set(false);
          closeAnalysisProgress(dialogRef, completed);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ results, visitors }) => {
        if (results.includes('failed')) this.toast.failure('一括BBS解析');
        else if (visitors === 'failed') this.toast.failure('人数解析');
        else if (visitors === 'skipped') this.toast.skipped('一括BBS解析');
        else this.toast.success('一括BBS解析');
        this.list.reload();
      });
  }

  protected openBbsDetail(event: MouseEvent, route: string[]): void {
    if (event.target instanceof Element && event.target.closest('a, button, .list-select-cell')) return;

    void this.router.navigate(route);
  }

  protected openStoreDialog(bar?: HappingBar): void {
    const locations = this.storeLocations();
    if (!bar && !locations?.hasDistrict) return;

    this.dialog
      .open<StoreDialogComponent, StoreDialogData, StoreDialogResult>(StoreDialogComponent, {
        data: { locations, store: bar },
        panelClass: 'admin-record-editor',
        exitAnimationDuration: 0,
        width: '35rem',
        maxWidth: 'calc(100vw - 2rem)',
        maxHeight: 'calc(100dvh - 2rem)',
      })
      .afterClosed()
      .subscribe(store => {
        if (!store) return;

        const request = bar
          ? this.http.put(`${happingBarsUrl}/${encodeURIComponent(bar.id)}`, store)
          : this.http.post(happingBarsUrl, store);
        this.list.update(request, '保存', status =>
          status === 409
            ? '選択した地区が見つかりません。一覧を更新してから選び直してください。'
            : '店舗を保存できませんでした。もう一度お試しください。',
        );
      });
  }

  protected openDeleteDialog(bar: HappingBar): void {
    confirmDelete(this.dialog, {
      title: '店舗を削除',
      name: bar.name,
      description: 'この店舗のBBS解析結果も削除されます。',
    }).subscribe(confirmed => {
      if (!confirmed) return;

      const request = this.http.delete<void>(`${happingBarsUrl}/${encodeURIComponent(bar.id)}`);
      this.list.update(request, '削除', () => '店舗を削除できませんでした。もう一度お試しください。');
    });
  }
}
