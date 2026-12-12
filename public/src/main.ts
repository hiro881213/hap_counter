import { HttpClient, provideHttpClient } from '@angular/common/http';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';

import type { paths } from '../../api-types/schema';

const testUrl = '/api/test' satisfies keyof paths;

@Component({
  selector: 'app-root',
  template: '<main><p role="status">{{ message() }}</p></main>',
  styleUrl: './styles.scss',
})
class AppComponent implements OnInit {
  private readonly http = inject(HttpClient);
  protected readonly message = signal('読み込み中…');

  ngOnInit(): void {
    this.http.get(testUrl, { responseType: 'text' }).subscribe({
      next: body => this.message.set(body),
      error: () => this.message.set('APIに接続できませんでした。'),
    });
  }
}

bootstrapApplication(AppComponent, {
  providers: [provideHttpClient()],
}).catch(error => console.error(error));
