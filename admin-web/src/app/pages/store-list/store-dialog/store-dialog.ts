import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import type { LocationInfo } from '../../../shared/location-catalog';
import { buildLocationHierarchy } from '../../../shared/location-hierarchy';

export type StoreDialogData = { readonly name: string } | { readonly locations: readonly LocationInfo[] };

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
  private readonly locations = 'locations' in this.data ? this.data.locations : [];
  protected readonly regions = buildLocationHierarchy(this.locations).roots.filter((node) => node.level === 'region');
  protected readonly selectedPlace = signal<{ readonly id: string; readonly path: string } | null>(null);
  protected readonly saveRequest = computed<StoreDialogResult | null>(() => {
    const name = this.name().trim();
    if (!name || Array.from(name).length > 64) return null;
    if (!this.creating) return { name };

    const place = this.selectedPlace();
    return place ? { name, locationId: place.id } : null;
  });

  protected selectDistrict(region: LocationInfo, prefecture: LocationInfo, district: LocationInfo): void {
    this.selectedPlace.set({
      id: district.identifierId,
      path: [region.name, prefecture.name, district.name].join(' / '),
    });
  }

  protected save(event: Event): void {
    event.preventDefault();
    const request = this.saveRequest();
    if (request) this.dialogRef.close(request);
  }
}
