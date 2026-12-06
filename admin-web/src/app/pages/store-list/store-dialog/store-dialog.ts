import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import type { StoreLocations } from '../store-locations';

export interface StoreDetails {
  readonly name: string;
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
  private readonly data = inject<StoreDialogData>(MAT_DIALOG_DATA);
  protected readonly creating = this.data.store === undefined;
  private readonly initialHomeUrl = this.data.store?.hpHomeUrl ?? '';
  private readonly initialBbsUrl = this.data.store?.hpBbsUrl ?? '';
  protected readonly title = this.creating ? '店舗追加' : '店舗更新';
  protected readonly name = signal(this.data.store?.name ?? '');
  protected readonly hpHomeUrl = signal(this.initialHomeUrl);
  protected readonly hpBbsUrl = signal(this.initialBbsUrl);
  protected readonly urlMaxLength = 32;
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

    const hpHomeUrl = this.hpHomeUrl().trim();
    const hpBbsUrl = this.hpBbsUrl().trim();
    if (hpHomeUrl.length > this.urlMaxLength || hpBbsUrl.length > this.urlMaxLength) return null;

    return {
      name,
      locationId: district?.id,
      hpHomeUrl: hpHomeUrl === this.initialHomeUrl ? undefined : hpHomeUrl,
      hpBbsUrl: hpBbsUrl === this.initialBbsUrl ? undefined : hpBbsUrl,
    };
  });

  protected save(event: Event): void {
    event.preventDefault();
    const request = this.saveRequest();
    if (request) this.dialogRef.close(request);
  }
}
