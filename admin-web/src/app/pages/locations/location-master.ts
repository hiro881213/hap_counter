import { DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal, type OnInit, type TemplateRef } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, type MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatRadioModule } from '@angular/material/radio';
import { ListHeaderComponent } from '../../shared/list-header/list-header';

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

const locationsUrl = '/api/admin/locations';

@Component({
  selector: 'app-location-master',
  imports: [
    DatePipe,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    MatRadioModule,
    ListHeaderComponent,
  ],
  templateUrl: './location-master.html',
  styleUrl: './location-master.scss',
})
export class LocationMasterComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  private addDialogRef?: MatDialogRef<unknown>;
  protected readonly locations = signal<readonly LocationInfo[] | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly locationType = signal<'region' | 'prefecture' | 'district' | null>(null);
  protected readonly name = signal('');
  protected readonly identifier = signal('');
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);
  protected readonly canSave = computed(() => {
    const name = this.name();
    return this.locationType() === 'region' && name.trim().length > 0 &&
      Array.from(name).length <= 64 && /^[A-Za-z]{1,32}$/.test(this.identifier());
  });
  protected readonly loading = computed(() => this.locations() === null && !this.loadFailed());

  ngOnInit(): void {
    this.reloadLocations();
  }

  protected openAddDialog(template: TemplateRef<unknown>): void {
    this.locationType.set(null);
    this.name.set('');
    this.identifier.set('');
    this.saveError.set(null);
    this.addDialogRef = this.dialog.open(template, { width: '32rem', maxWidth: 'calc(100vw - 2rem)' });
  }

  protected saveRegion(event: Event): void {
    event.preventDefault();
    const dialogRef = this.addDialogRef;
    if (!dialogRef || this.saving() || !this.canSave()) return;

    this.saving.set(true);
    this.saveError.set(null);
    dialogRef.disableClose = true;
    this.http.post<LocationInfo>(locationsUrl, { name: this.name(), identifier: this.identifier() }).subscribe({
      next: () => {
        this.saving.set(false);
        dialogRef.close();
        this.reloadLocations();
      },
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        dialogRef.disableClose = false;
        this.saveError.set(error.status === 409
          ? 'この識別子はすでに登録されています。'
          : '場所を保存できませんでした。もう一度お試しください。');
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
