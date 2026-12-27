import { HttpClient } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatRadioModule } from '@angular/material/radio';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import type { Subscription } from 'rxjs';
import type { components } from '../../../../../../api-types/schema';
import { formValues, nameValidator } from '../../../shared/editor-form';
import type { StoreLocations } from '../store-locations';

export type StoreDetails = Pick<
  components['schemas']['HappingBarInfo'],
  'name' | 'identifier' | 'locationId' | 'hpHomeUrl' | 'hpBbsUrl'
> &
  Partial<Pick<components['schemas']['HappingBarInfo'], 'bbsAnalysisEnabled' | 'postType'>>;

export interface StoreDialogData {
  readonly locations: StoreLocations | null;
  readonly store?: StoreDetails;
}

export type StoreDialogResult = components['schemas']['SaveHappingBarRequest'];

/** 変更していない項目は undefined にして送信せず、サーバーの値を維持する。 */
function ifChanged<T>(value: T, initial: T): T | undefined {
  return value === initial ? undefined : value;
}

@Component({
  selector: 'app-store-dialog',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    MatRadioModule,
    MatSlideToggleModule,
    MatTooltipModule,
  ],
  templateUrl: './store-dialog.html',
  styleUrl: './store-dialog.scss',
})
export class StoreDialogComponent {
  private readonly dialogRef = inject<MatDialogRef<StoreDialogComponent, StoreDialogResult>>(MatDialogRef);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private bbsCheck?: Subscription;
  protected readonly bbsStatus = signal<'idle' | 'checking' | 'success' | 'error'>('idle');
  protected readonly bbsStatusLabel = computed(
    () =>
      ({
        idle: '疎通確認',
        checking: '疎通確認中',
        success: '疎通確認成功',
        error: '疎通確認失敗',
      })[this.bbsStatus()],
  );
  private readonly data = inject<StoreDialogData>(MAT_DIALOG_DATA);
  protected readonly creating = this.data.store === undefined;
  private readonly initialIdentifier = this.data.store?.identifier ?? '';
  private readonly initialHomeUrl = this.data.store?.hpHomeUrl ?? '';
  private readonly initialBbsUrl = this.data.store?.hpBbsUrl ?? '';
  private readonly initialBbsAnalysisEnabled = this.data.store?.bbsAnalysisEnabled ?? false;
  private readonly initialPostType = this.data.store?.postType ?? 'INDIVIDUAL';
  protected readonly title = this.creating ? '店舗追加' : '店舗更新';
  protected readonly subtitle = this.data.store?.name ?? '店舗の情報と掲示板の設定を登録します';
  protected readonly identifierMaxLength = 32;
  protected readonly urlMaxLength = 64;
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: [this.data.store?.name ?? '', nameValidator('store')],
    identifier: [this.initialIdentifier, Validators.pattern(/^[A-Za-z0-9_-]{1,32}$/)],
    hpHomeUrl: [this.initialHomeUrl, Validators.maxLength(this.urlMaxLength)],
    hpBbsUrl: [this.initialBbsUrl, Validators.maxLength(this.urlMaxLength)],
    postType: [this.initialPostType],
    bbsAnalysisEnabled: [this.initialBbsAnalysisEnabled],
  });
  private readonly values = formValues(this.form);
  private readonly trimmedBbsUrl = computed(() => this.values().hpBbsUrl.trim());
  protected readonly canCheckBbsUrl = computed(() => this.trimmedBbsUrl() !== '' && this.bbsStatus() !== 'checking');
  /** 変更したBBS URLは、疎通確認に成功するまで保存できない。 */
  private readonly needsBbsCheck = computed(() => {
    const url = this.trimmedBbsUrl();
    return url !== '' && url !== this.initialBbsUrl && this.bbsStatus() !== 'success';
  });
  protected readonly bbsStatusMessage = computed(
    () =>
      ({
        idle: this.needsBbsCheck() ? '疎通確認が必要です' : '',
        checking: '接続を確認しています…',
        success: '接続できました',
        error: '接続できませんでした',
      })[this.bbsStatus()],
  );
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
    const { name, identifier, hpHomeUrl, postType, bbsAnalysisEnabled } = this.values();
    const district = this.selectedDistrict();
    if (this.form.invalid || this.needsBbsCheck() || (this.creating && !district)) return null;
    const homeUrl = hpHomeUrl.trim();
    const hpBbsUrl = this.trimmedBbsUrl();

    return {
      name: name.trim(),
      ...(identifier !== this.initialIdentifier ? { identifier } : {}),
      locationId: district?.id,
      hpHomeUrl: ifChanged(homeUrl, this.initialHomeUrl),
      hpBbsUrl: ifChanged(hpBbsUrl, this.initialBbsUrl),
      postType: ifChanged(postType, this.initialPostType),
      bbsAnalysisEnabled: ifChanged(bbsAnalysisEnabled, this.initialBbsAnalysisEnabled),
    };
  });

  constructor() {
    this.form.controls.hpBbsUrl.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.bbsCheck?.unsubscribe();
      this.bbsStatus.set('idle');
    });
  }

  protected checkBbsUrl(): void {
    if (!this.canCheckBbsUrl()) return;

    const url = this.trimmedBbsUrl();

    this.bbsStatus.set('checking');
    this.bbsCheck = this.http
      .post<void>('/batch-api/check-bbs-url', { url }, { timeout: 12_000 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.bbsStatus.set('success'),
        error: () => this.bbsStatus.set('error'),
      });
  }

  protected save(): void {
    const request = this.saveRequest();
    if (request) this.dialogRef.close(request);
  }
}
