import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonHeader, IonTitle, IonToolbar } from '@ionic/angular';

/** 公開画面の各ページで共通のヘッダー。 */
@Component({
  selector: 'app-page-header',
  imports: [IonHeader, IonTitle, IonToolbar, RouterLink],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title><a routerLink="/">hap_counter</a></ion-title>
      </ion-toolbar>
    </ion-header>
  `,
  styles: `
    :host {
      display: contents;
    }

    a {
      color: inherit;
      text-decoration: none;
    }
  `,
})
export class PageHeader {}
