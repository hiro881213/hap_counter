import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { IonCard, IonCardContent } from '@ionic/angular';
import type { paths } from '../../../../../api-types/schema';
import { PageLayout } from '../../shared/page-layout';

const testUrl = '/api/test' satisfies keyof paths;

@Component({
  selector: 'app-home',
  host: { class: 'ion-page' },
  imports: [IonCard, IonCardContent, PageLayout],
  template: `
    <app-page-layout heading="ホーム">
      <ion-card>
        <ion-card-content>
          <p role="status">{{ message() }}</p>
        </ion-card-content>
      </ion-card>
    </app-page-layout>
  `,
  styles: `
    ion-card {
      margin-inline: 0;
    }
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
