import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router, RouterLink } from '@angular/router';
import { catchError, finalize, forkJoin, map, of, switchMap, tap } from 'rxjs';
import { AdminListComponent } from '../../shared/admin-list/admin-list';
import { createAdminListState, type AdminListViewState } from '../../shared/admin-list/admin-list-state';
import { ListDeleteButtonComponent } from '../../shared/admin-list/list-delete-button';
import { ListEditButtonComponent } from '../../shared/admin-list/list-edit-button';
import { confirmDelete } from '../../shared/dialogs/delete-confirmation-dialog';
import { loadLocations } from '../../shared/location-catalog';
import { Toast } from '../../shared/toast';
import { closeAnalysisProgress, openAnalysisProgress, type AnalysisProgressStep } from './analysis-progress-dialog';
import { analyzeBbs, analyzeVisitors } from './bbs-analysis-api';
import type { AnalysisStepState } from './analysis-step';
import { AnalysisStatusComponent } from './analysis-status';
import { StoreDialogComponent, type StoreDialogData, type StoreDialogResult } from './store-dialog/store-dialog';
import { buildStoreLocations, type StoreLocations } from './store-locations';
import { happingBarsUrl, type HappingBar } from './store-record';
import {
  isStoreRegion,
  loadStoreRegion,
  regionOf,
  saveStoreRegion,
  storeRegions,
  type StoreRegion,
} from './store-region';

/**
 * BBS解析が有効な店舗を先に、無効な店舗を後に並べ、それぞれを都道府県→地区の読みの順（districtPaths の順）にする。
 * 地区が分からない店舗は同じ解析有無の中で最後にし、同じ地区の中は一覧APIの順（店舗名順）を保つ。
 */
function sortStores(records: readonly HappingBar[], locations: StoreLocations | null): readonly HappingBar[] {
  const districtOrder = new Map([...(locations?.districtPaths.keys() ?? [])].map((id, index) => [id, index]));
  const placeOrder = (bar: HappingBar) =>
    (bar.locationId ? districtOrder.get(bar.locationId) : undefined) ?? Number.MAX_SAFE_INTEGER;
  return [...records].sort(
    (a, b) => Number(!!b.bbsAnalysisEnabled) - Number(!!a.bbsAnalysisEnabled) || placeOrder(a) - placeOrder(b),
  );
}

const avatarToneCount = 8;

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
  return hash;
}

@Component({
  selector: 'app-store-list',
  imports: [
    AdminListComponent,
    AnalysisStatusComponent,
    DatePipe,
    ListDeleteButtonComponent,
    ListEditButtonComponent,
    MatButtonModule,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatTooltipModule,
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
  protected readonly list = createAdminListState(() =>
    forkJoin({
      bars: this.http.get<readonly HappingBar[]>(happingBarsUrl),
      locations: loadLocations(this.http).pipe(
        map(buildStoreLocations),
        catchError(() => of(null)),
      ),
    }).pipe(
      tap(({ locations }) => this.storeLocations.set(locations)),
      map(({ bars }) => bars),
    ),
  );

  // 選んだ地方の地区にある店舗だけを一覧に表示し、件数や選択の対象もその店舗に絞る。
  // 地方が分からない店舗は編集で直せるよう、どちらを選んでも表示する。
  protected readonly regions = storeRegions;
  protected readonly region = signal(loadStoreRegion());
  protected readonly regionRecords = computed(() => {
    const records = this.list.records();
    if (!records) return records;
    const locations = this.storeLocations();
    const filtered = records.filter(bar => {
      const storeRegion = regionOf(locations, bar.locationId);
      return !isStoreRegion(storeRegion) || storeRegion === this.region();
    });
    return sortStores(filtered, locations);
  });
  protected readonly regionList: AdminListViewState = { ...this.list, records: this.regionRecords };

  /**
   * 頭文字アイコンの文字。かなは記号に見えやすいため、識別子（ローマ字）の最初の英数字を優先し、
   * 識別子がなければ店舗名の最初の文字を大文字にして使う。
   */
  protected initial(bar: HappingBar): string {
    const fromIdentifier = bar.identifier?.match(/[A-Za-z0-9]/)?.[0];
    return (fromIdentifier ?? [...bar.name.trim()][0] ?? '?').toUpperCase();
  }

  /**
   * 頭文字アイコンの色（8色）。識別子（なければ店舗名）のハッシュで色を決め、表示中の店舗と重なる場合は
   * 空いている次の色にずらす。8色を使い切ったら、また全色を空きとして割り当てる。
   */
  private readonly avatarTones = computed(() => {
    const tones = new Map<string, number>();
    const key = (bar: HappingBar) => bar.identifier || bar.name;
    const stores = [...(this.regionRecords() ?? [])].sort(
      (a, b) => key(a).localeCompare(key(b)) || a.id.localeCompare(b.id),
    );
    let used = new Set<number>();
    for (const bar of stores) {
      if (used.size === avatarToneCount) used = new Set();
      let tone = fnv1a(key(bar)) % avatarToneCount;
      while (used.has(tone)) tone = (tone + 1) % avatarToneCount;
      used.add(tone);
      tones.set(bar.id, tone);
    }
    return tones;
  });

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

  protected selectRegion(region: StoreRegion): void {
    this.region.set(region);
    saveStoreRegion(region);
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
