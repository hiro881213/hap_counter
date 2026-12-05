import { HttpClient, type HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal, type Signal } from '@angular/core';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';

import { locationsUrl } from './locations-url';

interface LocationCategoryOption {
  readonly majorCategoryId: string;
  readonly middleCategoryId?: string | null;
  readonly name: string;
}

export interface AddLocationDialogData {
  readonly regions: Signal<readonly LocationCategoryOption[] | null>;
  readonly prefectures: Signal<readonly LocationCategoryOption[]>;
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
  protected readonly selectedRegion = signal<LocationCategoryOption | null>(null);
  protected readonly prefectureQuery = signal('');
  protected readonly selectedPrefecture = signal<LocationCategoryOption | null>(null);
  protected readonly prefecturesInRegion = computed(() => {
    const regionId = this.selectedRegion()?.majorCategoryId;
    return this.data.prefectures().filter((prefecture) => prefecture.majorCategoryId === regionId);
  });
  protected readonly filteredRegions = computed(() =>
    this.filterCategories(this.data.regions() ?? [], this.regionQuery()),
  );
  protected readonly filteredPrefectures = computed(() =>
    this.filterCategories(this.prefecturesInRegion(), this.prefectureQuery()),
  );
  protected readonly displayCategory = (category: LocationCategoryOption | null): string => category?.name ?? '';
  protected readonly name = signal('');
  protected readonly identifier = signal('');
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);
  private readonly parentCategories = computed(() => {
    const type = this.locationType();
    const region = this.selectedRegion();
    const prefecture = this.selectedPrefecture();
    if (type === 'region') return {};
    if (type === 'prefecture' && region) {
      return { majorCategoryId: region.majorCategoryId };
    }
    if (type === 'district' && region && prefecture?.middleCategoryId &&
        prefecture.majorCategoryId === region.majorCategoryId) {
      return { majorCategoryId: region.majorCategoryId, middleCategoryId: prefecture.middleCategoryId };
    }
    return null;
  });
  protected readonly canSave = computed(() => {
    const name = this.name();
    return this.parentCategories() !== null && name.trim().length > 0 &&
      Array.from(name).length <= 64 && /^[A-Za-z]{1,32}$/.test(this.identifier());
  });

  protected searchRegions(value: string): void {
    this.selectedRegion.set(null);
    this.regionQuery.set(value);
    this.searchPrefectures('');
  }

  protected selectRegion(region: LocationCategoryOption): void {
    if (this.selectedRegion()?.majorCategoryId !== region.majorCategoryId) {
      this.searchPrefectures('');
    }
    this.selectedRegion.set(region);
    this.regionQuery.set('');
  }

  protected searchPrefectures(value: string): void {
    this.selectedPrefecture.set(null);
    this.prefectureQuery.set(value);
  }

  protected selectPrefecture(prefecture: LocationCategoryOption): void {
    this.selectedPrefecture.set(prefecture);
    this.prefectureQuery.set('');
  }

  protected saveLocation(event: Event): void {
    event.preventDefault();
    const parentCategories = this.parentCategories();
    if (!parentCategories || this.saving() || !this.canSave()) return;

    const type = this.locationType();
    this.saving.set(true);
    this.saveError.set(null);
    this.dialogRef.disableClose = true;
    this.http.post(locationsUrl, { name: this.name(), identifier: this.identifier(), ...parentCategories }).subscribe({
      next: () => {
        this.saving.set(false);
        this.dialogRef.close(true);
      },
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        this.dialogRef.disableClose = false;
        if (error.status === 409) {
          this.saveError.set('この識別子はすでに登録されています。');
        } else if (type === 'district' && error.status === 404) {
          this.saveError.set('選択した地方と都道府県の組み合わせが見つかりません。選び直してください。');
        } else if (type === 'prefecture' && error.status === 404) {
          this.saveError.set('選択した地方が見つかりません。地方を選び直してください。');
        } else {
          this.saveError.set('場所を保存できませんでした。もう一度お試しください。');
        }
      },
    });
  }

  private filterCategories(categories: readonly LocationCategoryOption[], query: string): LocationCategoryOption[] {
    const search = query.trim().toLowerCase();
    return categories.filter((category) => category.name.toLowerCase().includes(search));
  }
}
