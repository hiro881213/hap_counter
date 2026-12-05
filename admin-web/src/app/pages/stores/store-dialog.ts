import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

export interface HappingBar {
  readonly id: string;
  readonly name: string;
}

@Component({
  selector: 'app-store-dialog',
  imports: [MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule],
  styleUrl: './store-dialog.scss',
  template: `
    <h2 mat-dialog-title class="editor-dialog-title">{{ bar ? '店舗更新' : '店舗追加' }}</h2>
    <form class="editor-dialog-form" (submit)="save($event)">
      <mat-dialog-content class="editor-dialog-content">
        <mat-form-field class="editor-field" appearance="outline" subscriptSizing="dynamic">
          <mat-label>店舗名</mat-label>
          <input matInput required #nameInput [value]="name()" (input)="name.set(nameInput.value)" />
          <mat-hint>64文字以内</mat-hint>
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions class="editor-dialog-actions" align="end">
        <button mat-button type="button" mat-dialog-close>閉じる</button>
        <button mat-flat-button type="submit" [disabled]="!validName()">保存</button>
      </mat-dialog-actions>
    </form>
  `,
})
export class StoreDialogComponent {
  private readonly dialogRef = inject<MatDialogRef<StoreDialogComponent, string>>(MatDialogRef);
  protected readonly bar = inject<HappingBar | null>(MAT_DIALOG_DATA);
  protected readonly name = signal(this.bar?.name ?? '');
  protected readonly validName = computed(() => {
    const length = Array.from(this.name().trim()).length;
    return length >= 1 && length <= 64;
  });

  protected save(event: Event): void {
    event.preventDefault();
    if (this.validName()) this.dialogRef.close(this.name().trim());
  }
}
