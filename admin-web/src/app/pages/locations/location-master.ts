import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { createAdminListState } from '../../shared/admin-list/admin-list-state';
import { confirmDelete } from '../../shared/dialogs/delete-confirmation-dialog';
import { AdminListComponent } from '../../shared/admin-list/admin-list';
import { AutoAnimateDirective } from '../../shared/auto-animate';
import { ChartComponent } from '../../shared/chart/chart';
import { accentColor, stackedBarOptions } from '../../shared/chart/chart-options';
import { ListDeleteButtonComponent } from '../../shared/admin-list/list-delete-button';
import { ListEditButtonComponent } from '../../shared/admin-list/list-edit-button';
import { AddLocationDialogComponent, type AddLocationDialogData } from './add-location/add-location-dialog';
import { buildLocationHierarchy, visibleLocationRows } from '../../shared/location-hierarchy';
import {
  loadLocations,
  locationLevel,
  locationsUrl,
  type CreateLocationRequest,
  type LocationInfo,
  type LocationLevel,
  type UpdateLocationRequest,
} from '../../shared/location-catalog';

/** グラフに表示する地区の最大数 */
const chartDistricts = 8;

@Component({
  selector: 'app-location-master',
  imports: [
    DatePipe,
    AdminListComponent,
    AutoAnimateDirective,
    ChartComponent,
    ListDeleteButtonComponent,
    ListEditButtonComponent,
  ],
  templateUrl: './location-master.html',
  styleUrl: './location-master.scss',
})
export class LocationMasterComponent {
  protected readonly levelLabels: Record<LocationLevel, string> = {
    region: '地方',
    prefecture: '都道府県',
    district: '地区',
  };
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  protected readonly list = createAdminListState(() => loadLocations(this.http));
  private readonly hierarchy = computed(() => buildLocationHierarchy(this.list.records() ?? []));
  private readonly regions = computed(() => (this.list.records() === null ? null : this.hierarchy().regions));
  private readonly prefectures = computed(() => this.hierarchy().prefectures);
  protected readonly expandedLocationIds = signal<ReadonlySet<string>>(new Set());
  protected readonly visibleRows = computed(() =>
    visibleLocationRows(this.hierarchy().roots, this.expandedLocationIds()),
  );

  /** 一覧の上に表示する件数と、店舗が多い地区。一覧を表示しない間は null にする。 */
  protected readonly overview = computed(() => {
    const locations = this.list.records();
    if (!locations?.length || this.list.busy()) return null;
    const inLevel = (level: LocationLevel) => locations.filter(location => locationLevel(location) === level);
    const districts = inLevel('district')
      .map(({ name, storeCount }) => ({ name, storeCount: storeCount ?? 0 }))
      .filter(({ storeCount }) => storeCount > 0)
      .sort((a, b) => b.storeCount - a.storeCount)
      .slice(0, chartDistricts);
    return {
      stores: inLevel('region').reduce((sum, { storeCount }) => sum + (storeCount ?? 0), 0),
      levels: (['region', 'prefecture', 'district'] as const).map(level => ({
        label: this.levelLabels[level],
        count: inLevel(level).length,
      })),
      chart: districts.length
        ? stackedBarOptions({
            categories: districts.map(({ name }) => ({ name })),
            series: [{ name: '登録店舗数', color: accentColor, values: districts.map(({ storeCount }) => storeCount) }],
            unit: '店舗',
            horizontal: true,
          })
        : null,
    };
  });

  protected toggleLocation(identifierId: string): void {
    this.expandedLocationIds.update(expandedIds => {
      const next = new Set(expandedIds);
      if (next.has(identifierId)) {
        next.delete(identifierId);
      } else {
        next.add(identifierId);
      }
      return next;
    });
  }

  protected openLocationDialog(location?: LocationInfo): void {
    this.dialog
      .open<AddLocationDialogComponent, AddLocationDialogData, CreateLocationRequest>(AddLocationDialogComponent, {
        data: { location, regions: this.regions, prefectures: this.prefectures, loadFailed: this.list.loadFailed },
        panelClass: 'admin-record-editor',
        exitAnimationDuration: 0,
        width: '35rem',
        maxWidth: 'calc(100vw - 2rem)',
        height: location ? undefined : '35rem',
        maxHeight: 'calc(100dvh - 2rem)',
      })
      .afterClosed()
      .subscribe(request => {
        if (!request) return;
        if (location) this.updateLocation(location.identifierId, request);
        else this.saveLocation(request);
      });
  }

  protected openDeleteDialog(location: LocationInfo): void {
    confirmDelete(this.dialog, { title: '場所を削除', name: location.name }).subscribe(confirmed => {
      if (confirmed) this.deleteLocation(location.identifierId);
    });
  }

  private deleteLocation(identifierId: string): void {
    const request = this.http.delete<void>(`${locationsUrl}/${encodeURIComponent(identifierId)}`);
    this.list.update(request, '削除', status =>
      status === 409
        ? '下位分類がある場所や、店舗に紐づいている場所は削除できません。'
        : '場所を削除できませんでした。もう一度お試しください。',
    );
  }

  private updateLocation(identifierId: string, location: UpdateLocationRequest): void {
    const { name, identifier } = location;
    this.list.update(
      this.http.patch<void>(`${locationsUrl}/${encodeURIComponent(identifierId)}`, { name, identifier }),
      '保存',
      status => {
        if (status === 409) return 'この識別子はすでに登録されています。';
        if (status === 404) return '編集対象の場所が見つかりません。';
        return '場所を保存できませんでした。もう一度お試しください。';
      },
    );
  }

  private saveLocation(location: CreateLocationRequest): void {
    this.list.update(this.http.post(locationsUrl, location), '保存', status => {
      if (status === 409) return 'この識別子はすでに登録されています。';
      if (status === 404 && location.middleCategoryId) {
        return '選択した地方と都道府県の組み合わせが見つかりません。選び直してください。';
      }
      if (status === 404 && location.majorCategoryId) {
        return '選択した地方が見つかりません。地方を選び直してください。';
      }
      return '場所を保存できませんでした。もう一度お試しください。';
    });
  }
}
