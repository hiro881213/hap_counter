import { HttpClient } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { createAdminListState } from '../../shared/admin-list/admin-list-state';
import { confirmDelete } from '../../shared/dialogs/delete-confirmation-dialog';
import { AdminListComponent } from '../../shared/admin-list/admin-list';
import { ListDeleteButtonComponent } from '../../shared/admin-list/list-delete-button';
import { StoreDialogComponent, type HappingBar } from './store-dialog';

const happingBarsUrl = '/api/admin/happing-bars';

@Component({
  selector: 'app-store-list',
  imports: [AdminListComponent, ListDeleteButtonComponent],
  templateUrl: './store-list.html',
  styleUrl: './store-list.scss',
})
export class StoreListComponent {
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  protected readonly list = createAdminListState(() => this.http.get<readonly HappingBar[]>(happingBarsUrl));

  protected openStoreDialog(bar?: HappingBar): void {
    this.dialog.open<StoreDialogComponent, HappingBar | null, string>(StoreDialogComponent, {
      data: bar ?? null,
      panelClass: 'admin-record-editor',
      exitAnimationDuration: 0,
      width: '35rem',
      maxWidth: 'calc(100vw - 2rem)',
      maxHeight: 'calc(100dvh - 2rem)',
    }).afterClosed().subscribe((name) => {
      if (!name) return;

      const request = bar
        ? this.http.put(`${happingBarsUrl}/${encodeURIComponent(bar.id)}`, { name })
        : this.http.post(happingBarsUrl, { name });
      this.list.update(request, () => '店舗を保存できませんでした。もう一度お試しください。');
    });
  }

  protected openDeleteDialog(bar: HappingBar): void {
    confirmDelete(this.dialog, { title: '店舗を削除', name: bar.name }).subscribe((confirmed) => {
      if (!confirmed) return;

      const request = this.http.delete<void>(`${happingBarsUrl}/${encodeURIComponent(bar.id)}`);
      this.list.update(request, () => '店舗を削除できませんでした。もう一度お試しください。');
    });
  }
}
