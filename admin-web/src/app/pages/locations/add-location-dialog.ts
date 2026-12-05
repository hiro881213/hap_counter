import { HttpClient, type HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal, type Signal } from '@angular/core';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';

import { locationsUrl } from './locations-url';

interface RegionOption {
  readonly majorCategoryId: string;
  readonly name: string;
}

export interface AddLocationDialogData {
  readonly regions: Signal<readonly RegionOption[] | null>;
  readonly loadFailed: Signal<boolean>;
}

@Component({
  selector: 'app-add-location-dialog',
  imports: [MatAutocompleteModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatRadioModule],
  templateUrl: './add-location-dialog.html',
  styleUrl: './add-location-dialog.scss',
})
export class AddLocationDialogComponent {
  private readonly http = inject(HttpClient);
  private readonly dialogRef = inject<MatDialogRef<AddLocationDialogComponent, boolean>>(MatDialogRef);
  protected readonly data = inject<AddLocationDialogData>(MAT_DIALOG_DATA);
  protected readonly locationType = signal<'region' | 'prefecture' | 'district' | null>(null);
  protected readonly regionQuery = signal('');
  protected readonly selectedRegion = signal<RegionOption | null>(null);
  protected readonly filteredRegions = computed(() => {
    const query = this.regionQuery().trim().toLowerCase();
    return this.data.regions()?.filter((region) => region.name.toLowerCase().includes(query)) ?? [];
  });
  protected readonly displayRegion = (region: RegionOption | null): string => region?.name ?? '';
  protected readonly name = signal('');
  protected readonly identifier = signal('');
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);
  protected readonly showsLocationFields = computed(() =>
    this.locationType() === 'region' || this.locationType() === 'prefecture',
  );
  protected readonly canSave = computed(() => {
    const name = this.name();
    const hasRequiredRegion = this.locationType() !== 'prefecture' || this.selectedRegion() !== null;
    return this.showsLocationFields() && hasRequiredRegion && name.trim().length > 0 &&
      Array.from(name).length <= 64 && /^[A-Za-z]{1,32}$/.test(this.identifier());
  });

  protected searchRegions(value: string): void {
    this.selectedRegion.set(null);
    this.regionQuery.set(value);
  }

  protected selectRegion(region: RegionOption): void {
    this.selectedRegion.set(region);
    this.regionQuery.set('');
  }

  protected saveLocation(event: Event): void {
    event.preventDefault();
    if (this.saving() || !this.canSave()) return;

    this.saving.set(true);
    this.saveError.set(null);
    this.dialogRef.disableClose = true;
    const fields = { name: this.name(), identifier: this.identifier() };
    const region = this.locationType() === 'prefecture' ? this.selectedRegion() : null;
    const request = region
      ? this.http.post(`${locationsUrl}/prefectures`, { ...fields, majorCategoryId: region.majorCategoryId })
      : this.http.post(locationsUrl, fields);

    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.dialogRef.close(true);
      },
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        this.dialogRef.disableClose = false;
        if (error.status === 409) {
          this.saveError.set('この識別子はすでに登録されています。');
        } else if (region && error.status === 404) {
          this.saveError.set('選択した地方が見つかりません。地方を選び直してください。');
        } else {
          this.saveError.set('場所を保存できませんでした。もう一度お試しください。');
        }
      },
    });
  }
}
