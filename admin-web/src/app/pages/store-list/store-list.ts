import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of, tap } from 'rxjs';
import { AdminListComponent } from '../../shared/admin-list/admin-list';
import { createAdminListState } from '../../shared/admin-list/admin-list-state';
import { ListDeleteButtonComponent } from '../../shared/admin-list/list-delete-button';
import { ListEditButtonComponent } from '../../shared/admin-list/list-edit-button';
import { confirmDelete } from '../../shared/dialogs/delete-confirmation-dialog';
import { loadLocations } from '../../shared/location-catalog';
import { AnalysisStatusComponent } from './analysis-status';
import { StoreDialogComponent, type StoreDialogData, type StoreDialogResult } from './store-dialog/store-dialog';
import { buildStoreLocations, type StoreLocations } from './store-locations';
import { happingBarsUrl, type HappingBar } from './store-record';

@Component({
  selector: 'app-store-list',
  imports: [
    AdminListComponent,
    AnalysisStatusComponent,
    DatePipe,
    ListDeleteButtonComponent,
    ListEditButtonComponent,
    MatButtonModule,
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

  // BBS URLがある店舗だけを選択でき、一覧の更新で消えた店舗や選択できなくなった店舗は選択から外す。
  private readonly checkedIds = signal<ReadonlySet<string>>(new Set());
  protected readonly selectableIds = computed(
    () => new Set((this.list.records() ?? []).filter(bar => bar.hpBbsUrl).map(bar => bar.id)),
  );
  protected readonly selectedIds = computed(
    () => new Set([...this.selectableIds()].filter(id => this.checkedIds().has(id))),
  );
  protected readonly allSelected = computed(() => {
    const count = this.selectableIds().size;
    return count > 0 && this.selectedIds().size === count;
  });
  protected readonly someSelected = computed(() => this.selectedIds().size > 0 && !this.allSelected());

  protected toggleStore(id: string, checked: boolean): void {
    const ids = new Set(this.selectedIds());
    if (checked) ids.add(id);
    else ids.delete(id);
    this.checkedIds.set(ids);
  }

  protected toggleAllStores(checked: boolean): void {
    this.checkedIds.set(checked ? this.selectableIds() : new Set());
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
