import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { catchError, forkJoin, map, of, tap } from 'rxjs';
import { AdminListComponent } from '../../shared/admin-list/admin-list';
import { createAdminListState } from '../../shared/admin-list/admin-list-state';
import { ListDeleteButtonComponent } from '../../shared/admin-list/list-delete-button';
import { confirmDelete } from '../../shared/dialogs/delete-confirmation-dialog';
import { loadLocations, locationLevel, type LocationInfo } from '../../shared/location-catalog';
import { buildLocationHierarchy } from '../../shared/location-hierarchy';
import { StoreDialogComponent, type StoreDialogData, type StoreDialogResult } from './store-dialog/store-dialog';

interface HappingBar {
  readonly id: string;
  readonly name: string;
  readonly locationId?: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

const happingBarsUrl = '/api/admin/happing-bars';

@Component({
  selector: 'app-store-list',
  imports: [DatePipe, AdminListComponent, ListDeleteButtonComponent],
  templateUrl: './store-list.html',
  styleUrl: './store-list.scss',
})
export class StoreListComponent {
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  private readonly locations = signal<readonly LocationInfo[] | null>(null);
  protected readonly hasDistrict = computed(() =>
    this.locations()?.some((location) => locationLevel(location) === 'district') ?? null,
  );
  protected readonly districtPaths = computed(() => {
    const paths = new Map<string, string>();
    const { roots } = buildLocationHierarchy(this.locations() ?? []);
    for (const region of roots) {
      if (region.level !== 'region') continue;
      for (const prefecture of region.children) {
        for (const district of prefecture.children) {
          const names = [region.location.name, prefecture.location.name, district.location.name];
          paths.set(district.location.identifierId, names.join(' > '));
        }
      }
    }
    return paths;
  });
  protected readonly list = createAdminListState(() => forkJoin({
    bars: this.http.get<readonly HappingBar[]>(happingBarsUrl),
    locations: loadLocations(this.http).pipe(catchError(() => of(null))),
  }).pipe(
    tap(({ locations }) => this.locations.set(locations)),
    map(({ bars }) => bars),
  ));

  protected openStoreDialog(bar?: HappingBar): void {
    if (!bar && this.hasDistrict() !== true) return;

    this.dialog.open<StoreDialogComponent, StoreDialogData, StoreDialogResult>(StoreDialogComponent, {
      data: bar ? { name: bar.name } : { locations: this.locations() ?? [] },
      panelClass: 'admin-record-editor',
      exitAnimationDuration: 0,
      width: '35rem',
      maxWidth: 'calc(100vw - 2rem)',
      maxHeight: 'calc(100dvh - 2rem)',
    }).afterClosed().subscribe((store) => {
      if (!store) return;

      const request = bar
        ? this.http.put(`${happingBarsUrl}/${encodeURIComponent(bar.id)}`, store)
        : this.http.post(happingBarsUrl, store);
      this.list.update(request, (status) => !bar && status === 409
        ? '選択した地区が見つかりません。一覧を更新してから選び直してください。'
        : '店舗を保存できませんでした。もう一度お試しください。');
    });
  }

  protected openDeleteDialog(bar: HappingBar): void {
    confirmDelete(this.dialog, { title: '店舗を削除', name: bar.name }).subscribe((confirmed) => {
      if (!confirmed) return;

      const request = this.http.delete<void>(`${happingBarsUrl}/${encodeURIComponent(bar.id)}`);
      this.list.update(request, () => '店舗を削除できませんでした。もう一度お試しください。');
    });
  }
}
