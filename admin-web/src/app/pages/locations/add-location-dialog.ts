import { HttpClient, type HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';

import { locationsUrl } from './locations-url';

@Component({
  selector: 'app-add-location-dialog',
  imports: [MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatRadioModule],
  templateUrl: './add-location-dialog.html',
  styleUrl: './add-location-dialog.scss',
})
export class AddLocationDialogComponent {
  private readonly http = inject(HttpClient);
  private readonly dialogRef = inject<MatDialogRef<AddLocationDialogComponent, boolean>>(MatDialogRef);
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

  protected saveRegion(event: Event): void {
    event.preventDefault();
    if (this.saving() || !this.canSave()) return;

    this.saving.set(true);
    this.saveError.set(null);
    this.dialogRef.disableClose = true;
    this.http.post(locationsUrl, { name: this.name(), identifier: this.identifier() }).subscribe({
      next: () => {
        this.saving.set(false);
        this.dialogRef.close(true);
      },
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        this.dialogRef.disableClose = false;
        this.saveError.set(error.status === 409
          ? 'この識別子はすでに登録されています。'
          : '場所を保存できませんでした。もう一度お試しください。');
      },
    });
  }
}
