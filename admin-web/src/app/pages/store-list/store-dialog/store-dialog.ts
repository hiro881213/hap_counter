import { HttpClient } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import type { Subscription } from 'rxjs';
import type { StoreLocations } from '../store-locations';

export interface StoreDetails {
  readonly name: string;
  readonly identifier?: string | null;
  readonly locationId?: string | null;
  readonly hpHomeUrl?: string | null;
  readonly hpBbsUrl?: string | null;
}

export interface StoreDialogData {
  readonly locations: StoreLocations | null;
  readonly store?: StoreDetails;
}

export interface StoreDialogResult {
  readonly name: string;
  readonly identifier?: string;
  readonly locationId?: string;
  readonly hpHomeUrl?: string;
  readonly hpBbsUrl?: string;
}

@Component({
  selector: 'app-store-dialog',
  imports: [MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatMenuModule, MatTooltipModule],
  templateUrl: './store-dialog.html',
  styleUrl: './store-dialog.scss',
})
export class StoreDialogComponent {
  private readonly dialogRef = inject<MatDialogRef<StoreDialogComponent, StoreDialogResult>>(MatDialogRef);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private bbsCheck?: Subscription;
  protected readonly bbsStatus = signal<'idle' | 'checking' | 'success' | 'error'>('idle');
  protected readonly bbsStatusLabel = computed(() => ({
    idle: '疎通確認',
    checking: '疎通確認中',
    success: '疎通確認成功',
    error: '疎通確認失敗',
  })[this.bbsStatus()]);
  private readonly data = inject<StoreDialogData>(MAT_DIALOG_DATA);
  private readonly creating = this.data.store === undefined;
  private readonly initialIdentifier = this.data.store?.identifier ?? '';
  private readonly initialHomeUrl = this.data.store?.hpHomeUrl ?? '';
  private readonly initialBbsUrl = this.data.store?.hpBbsUrl ?? '';
  protected readonly title = this.creating ? '店舗追加' : '店舗更新';
  protected readonly name = signal(this.data.store?.name ?? '');
  protected readonly identifier = signal(this.initialIdentifier);
  protected readonly identifierMaxLength = 32;
  protected readonly hpHomeUrl = signal(this.initialHomeUrl);
  protected readonly hpBbsUrl = signal(this.initialBbsUrl);
  private readonly trimmedBbsUrl = computed(() => this.hpBbsUrl().trim());
  protected readonly canCheckBbsUrl = computed(() => this.trimmedBbsUrl() !== '' && this.bbsStatus() !== 'checking');
  protected readonly urlMaxLength = 64;
  private readonly locations = this.data.locations;
  protected readonly regions = this.locations?.regions ?? [];
  protected readonly canSelectLocation = (this.locations?.districtPaths.size ?? 0) > 0;
  protected readonly selectedDistrictId = signal(this.data.store?.locationId ?? null);
  private readonly selectedDistrict = computed(() => {
    const id = this.selectedDistrictId();
    const path = id ? this.locations?.districtPaths.get(id) : undefined;
    return id && path ? { id, path } : null;
  });
  protected readonly selectedPath = computed(() => this.selectedDistrict()?.path.join(' / '));
  protected readonly saveRequest = computed<StoreDialogResult | null>(() => {
    const name = this.name().trim();
    if (!name || Array.from(name).length > 64) return null;
    const district = this.selectedDistrict();
    if (this.creating && !district) return null;

    const identifier = this.identifier();
    if (identifier && (identifier.length > this.identifierMaxLength || /[^A-Za-z0-9_-]/.test(identifier))) return null;

    const hpHomeUrl = this.hpHomeUrl().trim();
    const hpBbsUrl = this.trimmedBbsUrl();
    if (hpHomeUrl.length > this.urlMaxLength || hpBbsUrl.length > this.urlMaxLength) return null;
    if (hpBbsUrl && hpBbsUrl !== this.initialBbsUrl && this.bbsStatus() !== 'success') return null;

    return {
      name,
      ...(identifier !== this.initialIdentifier ? { identifier } : {}),
      locationId: district?.id,
      hpHomeUrl: hpHomeUrl === this.initialHomeUrl ? undefined : hpHomeUrl,
      hpBbsUrl: hpBbsUrl === this.initialBbsUrl ? undefined : hpBbsUrl,
    };
  });

  protected updateBbsUrl(value: string): void {
    this.bbsCheck?.unsubscribe();
    this.hpBbsUrl.set(value);
    this.bbsStatus.set('idle');
  }

  protected checkBbsUrl(): void {
    if (!this.canCheckBbsUrl()) return;

    const url = this.trimmedBbsUrl();

    this.bbsStatus.set('checking');
    this.bbsCheck = this.http.post<void>('/batch-api/check-bbs-url', { url }, { timeout: 12_000 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.bbsStatus.set('success'),
        error: () => this.bbsStatus.set('error'),
      });
  }

  protected save(event: Event): void {
    event.preventDefault();
    const request = this.saveRequest();
    if (request) this.dialogRef.close(request);
  }
}
