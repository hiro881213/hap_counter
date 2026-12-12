import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, type MatDialog } from '@angular/material/dialog';

interface DeleteConfirmation {
  readonly title: string;
  readonly name: string;
  readonly description?: string;
}

@Component({
  selector: 'app-delete-confirmation-dialog',
  imports: [MatButtonModule, MatDialogModule],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content>
      <p>「{{ data.name }}」を削除しますか？</p>
      @if (data.description) {
        <p>{{ data.description }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close data-cancel-delete>キャンセル</button>
      <button mat-flat-button type="button" [mat-dialog-close]="true">OK</button>
    </mat-dialog-actions>
  `,
})
export class DeleteConfirmationDialogComponent {
  protected readonly data = inject<DeleteConfirmation>(MAT_DIALOG_DATA);
}

export function confirmDelete(dialog: MatDialog, data: DeleteConfirmation) {
  return dialog
    .open<DeleteConfirmationDialogComponent, DeleteConfirmation, boolean>(DeleteConfirmationDialogComponent, {
      data,
      autoFocus: '[data-cancel-delete]',
      exitAnimationDuration: 0,
      width: '24rem',
      maxWidth: 'calc(100vw - 2rem)',
    })
    .afterClosed();
}
