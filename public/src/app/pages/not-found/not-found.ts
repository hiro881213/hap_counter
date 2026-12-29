import { Component, inject, RESPONSE_INIT } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageLayout } from '../../shared/page-layout';

@Component({
  selector: 'app-not-found',
  host: { class: 'ion-page' },
  imports: [PageLayout, RouterLink],
  template: `
    <app-page-layout heading="ページが見つかりません">
      <p><a routerLink="/">ホームに戻る</a></p>
    </app-page-layout>
  `,
})
export class NotFoundPage {
  constructor() {
    // SSR では HTTP 404 で返す。ブラウザーでは値がない。
    const response = inject(RESPONSE_INIT, { optional: true });
    if (response) response.status = 404;
  }
}
