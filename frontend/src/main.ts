import { HttpClient, provideHttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';

@Component({
  selector: 'app-root',
  template: '<main><p role="status">{{ message() }}</p></main>',
})
class AppComponent {
  private readonly http = inject(HttpClient);
  protected readonly message = signal('読み込み中…');

  ngOnInit(): void {
    this.http.get('/api/test', { responseType: 'text' }).subscribe({
      next: (body) => this.message.set(body),
      error: () => this.message.set('APIに接続できませんでした。'),
    });
  }
}

bootstrapApplication(AppComponent).catch((error) => console.error(error));
