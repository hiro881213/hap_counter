import { BarChart, PieChart } from 'echarts/charts';
import { AriaComponent, GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import * as echarts from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';

// 使う種類のグラフと部品だけを読み込む。
echarts.use([AriaComponent, BarChart, GridComponent, LegendComponent, PieChart, SVGRenderer, TooltipComponent]);

export { echarts };
