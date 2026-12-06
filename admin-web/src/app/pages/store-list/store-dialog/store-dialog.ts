import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import type { StoreLocations } from '../store-locations';

export interface StoreDialogData {
  readonly locations: StoreLocations | null;
  readonly store?: { readonly name: string; readonly locationId?: string | null };
}

export interface StoreDialogResult {
  readonly name: string;
  readonly locationId?: string;
}

@Component({
  selector: 'app-store-dialog',
  imports: [MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatMenuModule],
  templateUrl: './store-dialog.html',
  styleUrl: './store-dialog.scss',
})
export class StoreDialogComponent {
  private readonly dialogRef = inject<MatDialogRef<StoreDialogComponent, StoreDialogResult>>(MatDialogRef);
  private readonly data = inject<StoreDialogData>(MAT_DIALOG_DATA);
  private readonly creating = this.data.store === undefined;
  protected readonly title = this.creating ? '店舗追加' : '店舗更新';
  protected readonly name = signal(this.data.store?.name ?? '');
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
    if (district) return { name, locationId: district.id };
    return this.creating ? null : { name };
  });

  protected save(event: Event): void {
    event.preventDefault();
    const request = this.saveRequest();
    if (request) this.dialogRef.close(request);
  }
}
