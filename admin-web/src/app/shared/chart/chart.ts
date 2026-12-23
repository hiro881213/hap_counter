import { Component, input } from '@angular/core';
import type { EChartsCoreOption } from 'echarts/core';
import { NgxEchartsDirective, provideEchartsCore } from 'ngx-echarts';

/** 親の大きさに合わせて表示するグラフ。高さは使う画面で指定し、読み上げ用の説明を label で渡す。 */
@Component({
  selector: 'app-chart',
  imports: [NgxEchartsDirective],
  // ECharts は大きいため、グラフを表示する画面を開いたときに読み込む。
  providers: [provideEchartsCore({ echarts: () => import('./echarts').then(m => m.echarts) })],
  template: `<div echarts role="img" [attr.aria-label]="label()" [options]="options()" [initOpts]="initOpts"></div>`,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }

    div {
      inline-size: 100%;
      block-size: 100%;
    }
  `,
})
export class ChartComponent {
  readonly options = input.required<EChartsCoreOption>();
  readonly label = input.required<string>();
  protected readonly initOpts = { renderer: 'svg' } as const;
}
