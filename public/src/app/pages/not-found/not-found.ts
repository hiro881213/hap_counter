import { Component, inject, RESPONSE_INIT } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular';
import { PageHeader } from '../../shared/page-header';

@Component({
  selector: 'app-not-found',
  host: { class: 'ion-page' },
  imports: [IonContent, PageHeader, RouterLink],
  template: `
    <app-page-header />
    <ion-content>
      <div class="page">
        <h1>ページが見つかりません</h1>
        <p><a routerLink="/">ホームに戻る</a></p>
      </div>
    </ion-content>
  `,
})
export class NotFoundPage {
  constructor() {
    // SSR では HTTP 404 で返す。ブラウザーでは値がない。
    const response = inject(RESPONSE_INIT, { optional: true });
    if (response) response.status = 404;
  }
}
