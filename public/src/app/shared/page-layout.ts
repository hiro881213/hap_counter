import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';

/** 公開画面の各ページで共通の枠。ヘッダーと見出しを表示し、その下に中身を並べる。 */
@Component({
  selector: 'app-page-layout',
  imports: [IonContent, IonHeader, IonTitle, IonToolbar, RouterLink],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title><a routerLink="/">hap_counter</a></ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="page">
        <h1>{{ heading() }}</h1>
        <ng-content />
      </div>
    </ion-content>
  `,
  styles: `
    :host {
      display: contents;
    }

    ion-title a {
      color: inherit;
      text-decoration: none;
    }

    .page {
      max-inline-size: 60rem;
      margin-inline: auto;
      padding: clamp(1rem, 5vw, 3rem);
      line-height: 1.65;
    }

    h1 {
      margin: 0 0 1.25rem;
      font-size: clamp(1.5rem, 3.5vw, 1.875rem);
      font-weight: 600;
      line-height: 1.35;
    }
  `,
})
export class PageLayout {
  readonly heading = input.required<string>();
}
