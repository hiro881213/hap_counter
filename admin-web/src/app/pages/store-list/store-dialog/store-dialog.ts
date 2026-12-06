import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import type { StoreLocations } from '../store-locations';

export type StoreDialogData = { readonly name: string } | { readonly locations: StoreLocations };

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
  protected readonly creating = 'locations' in this.data;
  protected readonly title = this.creating ? '店舗追加' : '店舗更新';
  protected readonly name = signal('name' in this.data ? this.data.name : '');
  private readonly locations = 'locations' in this.data ? this.data.locations : null;
  protected readonly regions = this.locations?.regions ?? [];
  protected readonly selectedDistrictId = signal<string | null>(null);
  protected readonly selectedPath = computed(() => {
    const id = this.selectedDistrictId();
    return id ? this.locations?.districtPaths.get(id)?.join(' / ') : undefined;
  });
  protected readonly saveRequest = computed<StoreDialogResult | null>(() => {
    const name = this.name().trim();
    if (!name || Array.from(name).length > 64) return null;
    if (!this.creating) return { name };

    const locationId = this.selectedDistrictId();
    return locationId && this.locations?.districtPaths.has(locationId) ? { name, locationId } : null;
  });

  protected save(event: Event): void {
    event.preventDefault();
    const request = this.saveRequest();
    if (request) this.dialogRef.close(request);
  }
}
