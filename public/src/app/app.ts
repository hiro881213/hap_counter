import { Component } from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular';

// Ionic は描画後に要素を並べ替えるため、Angular のハイドレーションの対象から外し、ブラウザーで描画し直す。
@Component({
  selector: 'app-root',
  imports: [IonApp, IonRouterOutlet],
  template: '<ion-app ngSkipHydration><ion-router-outlet /></ion-app>',
})
export class AppComponent {}
