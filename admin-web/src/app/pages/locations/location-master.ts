import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal, type OnInit } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { createAdminListState } from '../../shared/admin-list-state';
import { confirmDelete } from '../../shared/delete-confirmation-dialog';
import { ListHeaderComponent } from '../../shared/list-header/list-header';
import { AddLocationDialogComponent, type AddLocationDialogData } from './add-location/add-location-dialog';
import { buildLocationHierarchy, visibleLocationRows } from './location-hierarchy';
import type { CreateLocationRequest, LocationInfo } from './location-model';

const locationsUrl = '/api/admin/locations';

@Component({
  selector: 'app-location-master',
  imports: [DatePipe, MatProgressBarModule, ListHeaderComponent],
  templateUrl: './location-master.html',
  styleUrl: './location-master.scss',
})
export class LocationMasterComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  protected readonly list = createAdminListState(() => this.http.get<readonly LocationInfo[]>(locationsUrl));
  private readonly hierarchy = computed(() => buildLocationHierarchy(this.list.records() ?? []));
  private readonly regions = computed(() => this.list.records() === null ? null : this.hierarchy().regions);
  private readonly prefectures = computed(() => this.hierarchy().prefectures);
  protected readonly expandedLocationIds = signal<ReadonlySet<string>>(new Set());
  protected readonly visibleRows = computed(() =>
    visibleLocationRows(this.hierarchy().roots, this.expandedLocationIds()),
  );

  ngOnInit(): void {
    this.list.reload();
  }

  protected toggleLocation(identifierId: string): void {
    this.expandedLocationIds.update((expandedIds) => {
      const next = new Set(expandedIds);
      if (next.has(identifierId)) {
        next.delete(identifierId);
      } else {
        next.add(identifierId);
      }
      return next;
    });
  }

  protected openAddDialog(): void {
    this.dialog.open<AddLocationDialogComponent, AddLocationDialogData, CreateLocationRequest>(AddLocationDialogComponent, {
      data: { regions: this.regions, prefectures: this.prefectures, loadFailed: this.list.loadFailed },
      panelClass: 'admin-record-editor',
      exitAnimationDuration: 0,
      width: '35rem',
      maxWidth: 'calc(100vw - 2rem)',
      height: '35rem',
      maxHeight: 'calc(100dvh - 2rem)',
    }).afterClosed().subscribe((location) => {
      if (location) this.saveLocation(location);
    });
  }

  protected openDeleteDialog(location: LocationInfo): void {
    confirmDelete(this.dialog, { title: '場所を削除', name: location.name }).subscribe((confirmed) => {
      if (confirmed) this.deleteLocation(location.identifierId);
    });
  }

  private deleteLocation(identifierId: string): void {
    const request = this.http.delete<void>(`${locationsUrl}/${encodeURIComponent(identifierId)}`);
    this.list.update(request, (status) => status === 409
      ? 'この場所には下位分類があるため削除できません。'
      : '場所を削除できませんでした。もう一度お試しください。');
  }

  private saveLocation(location: CreateLocationRequest): void {
    this.list.update(this.http.post(locationsUrl, location), (status) => {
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
