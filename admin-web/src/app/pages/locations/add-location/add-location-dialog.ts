import { Component, computed, inject, linkedSignal, signal, type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import type { CreateLocationRequest, LocationInfo, LocationLevel } from '../../../shared/location-catalog';
import { nameValidator } from '../../../shared/name-validator';
import { LocationCategorySelectComponent } from './location-category-select';

export interface AddLocationDialogData {
  readonly location?: LocationInfo;
  readonly regions: Signal<readonly LocationInfo[] | null>;
  readonly prefectures: Signal<readonly LocationInfo[]>;
  readonly loadFailed: Signal<boolean>;
}

@Component({
  selector: 'app-add-location-dialog',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatRadioModule,
    LocationCategorySelectComponent,
  ],
  templateUrl: './add-location-dialog.html',
  styleUrl: './add-location-dialog.scss',
})
export class AddLocationDialogComponent {
  private readonly dialogRef = inject<MatDialogRef<AddLocationDialogComponent, CreateLocationRequest>>(MatDialogRef);
  protected readonly data = inject<AddLocationDialogData>(MAT_DIALOG_DATA);
  protected readonly canSelectPrefecture = computed(() => (this.data.regions()?.length ?? 0) > 0);
  protected readonly canSelectDistrict = computed(
    () => this.canSelectPrefecture() && this.data.prefectures().length > 0,
  );
  protected readonly locationType = linkedSignal<LocationLevel | null>(() =>
    this.data.regions()?.length === 0 ? 'region' : null,
  );
  protected readonly regionQuery = signal('');
  protected readonly selectedRegion = signal<LocationInfo | null>(null);
  protected readonly prefectureQuery = signal('');
  protected readonly selectedPrefecture = signal<LocationInfo | null>(null);
  protected readonly prefecturesInRegion = computed(() => {
    const regionId = this.selectedRegion()?.majorCategoryId;
    return this.data.prefectures().filter(prefecture => prefecture.majorCategoryId === regionId);
  });
  protected readonly regionHint = computed(() => {
    if (this.data.loadFailed()) return '地方を取得できませんでした。';
    const regions = this.data.regions();
    if (regions === null) return '地方を読み込み中…';
    return regions.length === 0 ? '登録済みの地方はありません。' : undefined;
  });
  protected readonly prefectureHint = computed(() => {
    if (!this.selectedRegion()) return '先に大分類を選択してください。';
    return this.prefecturesInRegion().length === 0 ? 'この地方に登録済みの都道府県はありません。' : undefined;
  });
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: [this.data.location?.name ?? '', nameValidator(false)],
    identifier: [this.data.location?.identifier ?? '', [Validators.required, Validators.pattern(/^[A-Za-z]{1,32}$/)]],
  });
  private readonly values = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  private readonly parentCategories = computed(() => {
    const type = this.locationType();
    const region = this.selectedRegion();
    const prefecture = this.selectedPrefecture();
    if (type === 'region') return {};
    if (type === 'prefecture' && region) {
      return { majorCategoryId: region.majorCategoryId };
    }
    if (
      type === 'district' &&
      region &&
      prefecture?.middleCategoryId &&
      prefecture.majorCategoryId === region.majorCategoryId
    ) {
      return { majorCategoryId: region.majorCategoryId, middleCategoryId: prefecture.middleCategoryId };
    }
    return null;
  });
  private readonly saveRequest = computed<CreateLocationRequest | null>(() => {
    const { name = '', identifier = '' } = this.values();
    const parents = this.data.location ? {} : this.parentCategories();
    if (this.form.invalid || !parents) return null;
    return { name, identifier, ...parents };
  });
  protected readonly canSave = computed(() => this.saveRequest() !== null);

  protected selectRegion(region: LocationInfo | null): void {
    if (this.selectedRegion()?.majorCategoryId !== region?.majorCategoryId) {
      this.selectedPrefecture.set(null);
      this.prefectureQuery.set('');
    }
    this.selectedRegion.set(region);
  }

  protected saveLocation(): void {
    const request = this.saveRequest();
    if (request) this.dialogRef.close(request);
  }
}
