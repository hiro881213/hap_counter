import { DatePipe } from '@angular/common';
import { HttpClient, type HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal, type OnInit, type TemplateRef } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import type { Observable } from 'rxjs';
import { ListHeaderComponent } from '../../shared/list-header/list-header';
import { AddLocationDialogComponent, type AddLocationDialogData, type CreateLocationRequest } from './add-location-dialog';
import { locationsUrl } from './locations-url';

interface LocationInfo {
  readonly identifierId: string;
  readonly majorCategoryId: string;
  readonly middleCategoryId?: string | null;
  readonly minorCategoryId?: string | null;
  readonly name: string;
  readonly identifier: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

interface LocationNode {
  readonly location: LocationInfo;
  readonly children: LocationNode[];
}

interface LocationRow {
  readonly node: LocationNode;
  readonly depth: number;
}

@Component({
  selector: 'app-location-master',
  imports: [DatePipe, MatButtonModule, MatDialogModule, MatProgressBarModule, ListHeaderComponent],
  templateUrl: './location-master.html',
  styleUrl: './location-master.scss',
})
export class LocationMasterComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  private readonly updating = signal(false);
  protected readonly updateError = signal<string | null>(null);
  protected readonly locations = signal<readonly LocationInfo[] | null>(null);
  protected readonly loadFailed = signal(false);
  private readonly regions = computed(() => this.locations()?.filter(
    (location) => location.middleCategoryId == null && location.minorCategoryId == null,
  ) ?? null);
  private readonly prefectures = computed(() => this.locations()?.filter(
    (location) => location.middleCategoryId != null && location.minorCategoryId == null,
  ) ?? []);
  protected readonly busy = computed(() => this.updating() || (this.locations() === null && !this.loadFailed()));
  protected readonly expandedLocationIds = signal<ReadonlySet<string>>(new Set());
  private readonly locationTree = computed(() => {
    const nodes = (this.locations() ?? []).map((location): LocationNode => ({ location, children: [] }));
    const regions = new Map<string, LocationNode>();
    const prefectures = new Map<string, LocationNode>();
    for (const node of nodes) {
      const { majorCategoryId, middleCategoryId, minorCategoryId } = node.location;
      if (minorCategoryId != null) continue;
      if (middleCategoryId == null) {
        regions.set(majorCategoryId, node);
      } else {
        prefectures.set(`${majorCategoryId}/${middleCategoryId}`, node);
      }
    }

    const roots: LocationNode[] = [];
    for (const node of nodes) {
      const { majorCategoryId, middleCategoryId, minorCategoryId } = node.location;
      let parent: LocationNode | undefined;
      if (minorCategoryId != null) {
        parent = prefectures.get(`${majorCategoryId}/${middleCategoryId}`);
      } else if (middleCategoryId != null) {
        parent = regions.get(majorCategoryId);
      }
      (parent?.children ?? roots).push(node);
    }
    return roots;
  });
  protected readonly visibleRows = computed(() => {
    const expandedIds = this.expandedLocationIds();
    function visibleNodes(nodes: readonly LocationNode[], depth: number): LocationRow[] {
      return nodes.flatMap((node) => [
        { node, depth },
        ...(expandedIds.has(node.location.identifierId) ? visibleNodes(node.children, depth + 1) : []),
      ]);
    }
    return visibleNodes(this.locationTree(), 0);
  });

  ngOnInit(): void {
    this.reloadLocations();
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
      data: { regions: this.regions, prefectures: this.prefectures, loadFailed: this.loadFailed.asReadonly() },
      panelClass: 'location-add-dialog',
      exitAnimationDuration: 0,
      width: '35rem',
      maxWidth: 'calc(100vw - 2rem)',
      height: '35rem',
      maxHeight: 'calc(100dvh - 2rem)',
    }).afterClosed().subscribe((location) => {
      if (location) this.saveLocation(location);
    });
  }

  protected openDeleteDialog(template: TemplateRef<unknown>, location: LocationInfo): void {
    this.dialog.open<unknown, LocationInfo, boolean>(template, {
      data: location,
      autoFocus: '[data-cancel-delete]',
      exitAnimationDuration: 0,
      width: '24rem',
      maxWidth: 'calc(100vw - 2rem)',
    }).afterClosed().subscribe((confirmed) => {
      if (confirmed) this.deleteLocation(location.identifierId);
    });
  }

  private deleteLocation(identifierId: string): void {
    const request = this.http.delete<void>(`${locationsUrl}/${encodeURIComponent(identifierId)}`);
    this.updateLocations(request, (status) => status === 409
      ? 'この場所には下位分類があるため削除できません。'
      : '場所を削除できませんでした。もう一度お試しください。');
  }

  private saveLocation(location: CreateLocationRequest): void {
    this.updateLocations(this.http.post(locationsUrl, location), (status) => {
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

  private updateLocations(request: Observable<unknown>, errorMessage: (status: number) => string): void {
    if (this.busy()) return;

    this.updating.set(true);
    this.updateError.set(null);
    request.subscribe({
      next: () => {
        this.reloadLocations();
        this.updating.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.updating.set(false);
        this.updateError.set(errorMessage(error.status));
      },
    });
  }

  protected reloadLocations(): void {
    this.locations.set(null);
    this.loadFailed.set(false);
    this.http.get<readonly LocationInfo[]>(locationsUrl).subscribe({
      next: (locations) => this.locations.set(locations),
      error: () => this.loadFailed.set(true),
    });
  }
}
