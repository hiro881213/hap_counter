import { HttpClient, provideHttpClient } from '@angular/common/http';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { bootstrapApplication } from '@angular/platform-browser';

interface HappingBar {
  readonly id: string;
  readonly name: string;
}

@Component({
  selector: 'app-root',
  imports: [MatProgressBarModule],
  templateUrl: './admin.html',
  styleUrl: './admin.scss',
})
class AdminAppComponent implements OnInit {
  private readonly http = inject(HttpClient);
  protected readonly bars = signal<readonly HappingBar[] | null>(null);
  protected readonly loadFailed = signal(false);

  ngOnInit(): void {
    this.http.get<readonly HappingBar[]>('/api/admin/happing-bars').subscribe({
      next: (bars) => this.bars.set(bars),
      error: () => this.loadFailed.set(true),
    });
  }
}

bootstrapApplication(AdminAppComponent, {
  providers: [provideHttpClient()],
}).catch((error) => console.error(error));
