import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

@Component({
  selector: 'app-store-dialog',
  imports: [MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule],
  templateUrl: './store-dialog.html',
  styleUrl: './store-dialog.scss',
})
export class StoreDialogComponent {
  private readonly dialogRef = inject<MatDialogRef<StoreDialogComponent, string>>(MatDialogRef);
  private readonly initialName = inject<string | null>(MAT_DIALOG_DATA);
  protected readonly title = this.initialName === null ? '店舗追加' : '店舗更新';
  protected readonly name = signal(this.initialName ?? '');
  protected readonly validatedName = computed(() => {
    const name = this.name().trim();
    return name.length > 0 && Array.from(name).length <= 64 ? name : null;
  });

  protected save(event: Event): void {
    event.preventDefault();
    const name = this.validatedName();
    if (name !== null) this.dialogRef.close(name);
  }
}
