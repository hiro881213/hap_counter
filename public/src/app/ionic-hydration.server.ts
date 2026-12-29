import {
  createEnvironmentInjector,
  DOCUMENT,
  EnvironmentInjector,
  type EnvironmentProviders,
  importProvidersFrom,
  inject,
  makeEnvironmentProviders,
} from '@angular/core';
import { BEFORE_APP_SERIALIZED } from '@angular/platform-server';
import { IonicServerModule } from '@ionic/angular-server';

/**
 * Ionic の部品をサーバーで描画し、JavaScript の読み込み前から内容を表示する。
 *
 * Ionic のサーバー描画は、`ion-app` や `ion-card-content` など slot を持たない部品の中身を `hidden` にするため、
 * 描画後に外す。Ionic は元の `hidden` の値を `s-ih` に残すので、アプリが自分で隠した要素は隠したままになる。
 */
export function provideIonicServerRendering(): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: BEFORE_APP_SERIALIZED,
      multi: true,
      useFactory: () => {
        const document = inject(DOCUMENT);
        const ionic = createEnvironmentInjector([importProvidersFrom(IonicServerModule)], inject(EnvironmentInjector));
        const renderIonic = ionic.get(BEFORE_APP_SERIALIZED);

        return async () => {
          await Promise.all(renderIonic.map(render => render()));
          for (const element of document.querySelectorAll<HTMLElement & { 's-ih'?: boolean }>('[hidden]')) {
            if (element['s-ih'] === false) element.removeAttribute('hidden');
          }
        };
      },
    },
  ]);
}
