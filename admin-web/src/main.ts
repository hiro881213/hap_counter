import { HttpClient, provideHttpClient } from '@angular/common/http';
import { Component, computed, inject, signal, type OnInit, type TemplateRef } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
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
  protected readonly bars = signal<readonly HappingBar[] | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly loading = computed(() => this.bars() === null && !this.loadFailed());

  ngOnInit(): void {
    this.reloadBars();
  }

  protected openAddDialog(template: TemplateRef<unknown>): void {
    this.dialog.open(template, { width: '22rem', maxWidth: 'calc(100vw - 2rem)' });
  }

  protected reloadBars(): void {
    this.bars.set(null);
    this.loadFailed.set(false);
    this.http.get<readonly HappingBar[]>('/api/admin/happing-bars').subscribe({
      next: (bars) => this.bars.set(bars),
      error: () => this.loadFailed.set(true),
    });
  }
}

bootstrapApplication(AdminAppComponent, {
  providers: [provideHttpClient()],
}).catch((error) => console.error(error));
