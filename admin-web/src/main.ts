import { HttpClient, provideHttpClient } from '@angular/common/http';
import { Component, computed, inject, signal, type OnInit, type TemplateRef } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, type MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { bootstrapApplication } from '@angular/platform-browser';

interface HappingBar {
  readonly id: string;
  readonly name: string;
}

@Component({
  selector: 'app-root',
  imports: [MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatProgressBarModule],
  templateUrl: './admin.html',
  styleUrl: './admin.scss',
})
class AdminAppComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  private addDialogRef?: MatDialogRef<unknown>;
  private deleteDialogRef?: MatDialogRef<unknown>;
  protected readonly bars = signal<readonly HappingBar[] | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly loading = computed(() => this.bars() === null && !this.loadFailed());
  protected readonly storeName = signal('');
  protected readonly saving = signal(false);
  protected readonly saveFailed = signal(false);
  protected readonly deleting = signal(false);
  protected readonly deleteFailed = signal(false);
  protected readonly validStoreName = computed(() => {
    const length = Array.from(this.storeName().trim()).length;
    return length >= 1 && length <= 64;
  });

  ngOnInit(): void {
    this.reloadBars();
  }

  protected openAddDialog(template: TemplateRef<unknown>): void {
    this.storeName.set('');
    this.saveFailed.set(false);
    this.addDialogRef = this.dialog.open(template, { width: '22rem', maxWidth: 'calc(100vw - 2rem)' });
  }

  protected saveBar(event: Event): void {
    event.preventDefault();
    const dialogRef = this.addDialogRef;
    if (!dialogRef || this.saving() || !this.validStoreName()) return;

    this.saving.set(true);
    this.saveFailed.set(false);
    dialogRef.disableClose = true;
    this.http.post<HappingBar>('/api/admin/happing-bars', { name: this.storeName().trim() }).subscribe({
      next: () => {
        this.saving.set(false);
        dialogRef.close();
        this.reloadBars();
      },
      error: () => {
        this.saving.set(false);
        dialogRef.disableClose = false;
        this.saveFailed.set(true);
      },
    });
  }

  protected reloadBars(): void {
    this.bars.set(null);
    this.loadFailed.set(false);
    this.http.get<readonly HappingBar[]>('/api/admin/happing-bars').subscribe({
      next: (bars) => this.bars.set(bars),
      error: () => this.loadFailed.set(true),
    });
  }

  protected openDeleteDialog(template: TemplateRef<unknown>, bar: HappingBar): void {
    this.deleteFailed.set(false);
    this.deleteDialogRef = this.dialog.open(template, {
      data: bar,
      autoFocus: '[data-cancel-delete]',
      width: '22rem',
      maxWidth: 'calc(100vw - 2rem)',
    });
  }

  protected deleteBar(id: string): void {
    const dialogRef = this.deleteDialogRef;
    if (!dialogRef || this.deleting()) return;

    this.deleting.set(true);
    this.deleteFailed.set(false);
    dialogRef.disableClose = true;
    this.http.delete<void>(`/api/admin/happing-bars/${encodeURIComponent(id)}`).subscribe({
      next: () => {
        this.deleting.set(false);
        dialogRef.close();
        this.reloadBars();
      },
      error: () => {
        this.deleting.set(false);
        dialogRef.disableClose = false;
        this.deleteFailed.set(true);
      },
    });
  }
}

bootstrapApplication(AdminAppComponent, {
  providers: [provideHttpClient()],
}).catch((error) => console.error(error));
