import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { IonCard, IonCardContent, IonContent } from '@ionic/angular';
import type { paths } from '../../../../../api-types/schema';
import { PageHeader } from '../../shared/page-header';

const testUrl = '/api/test' satisfies keyof paths;

@Component({
  selector: 'app-home',
  host: { class: 'ion-page' },
  imports: [IonCard, IonCardContent, IonContent, PageHeader],
  template: `
    <app-page-header />
    <ion-content>
      <div class="page">
        <h1>ホーム</h1>
        <ion-card>
          <ion-card-content>
            <p role="status">{{ message() }}</p>
          </ion-card-content>
        </ion-card>
      </div>
    </ion-content>
  `,
})
export class HomePage {
  protected readonly message = signal('読み込み中…');

  constructor() {
    inject(HttpClient)
      .get(testUrl, { responseType: 'text' })
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: body => this.message.set(body),
        error: () => this.message.set('APIに接続できませんでした。'),
      });
  }
}
