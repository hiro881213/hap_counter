import type { EChartsCoreOption } from 'echarts/core';

// グラフの色は CSS の変数を使えないため、styles.scss の配色と同じ値を指定する。
const textColor = '#3b3b47';
const mutedColor = '#62626f';
const lineColor = '#e4e4e9';
const surfaceColor = '#fff';
export const accentColor = '#5d5fe8';

export interface ChartCategory {
  name: string;
  /** 省略すると通常の文字色にする。 */
  color?: string;
}

export interface ChartSeries {
  name: string;
  color: string;
  values: readonly number[];
}

interface StackedBars {
  categories: readonly ChartCategory[];
  series: readonly ChartSeries[];
  unit: string;
  /** 項目名が長いときは横向きの棒にし、先頭の項目を上に置く。 */
  horizontal?: boolean;
}

/** 内訳を積み重ねた棒グラフ。棒の先に合計を表示し、内訳は吹き出しで確認できるようにする。 */
export function stackedBarOptions({ categories, series, unit, horizontal = false }: StackedBars): EChartsCoreOption {
  const totals = categories.map((_, index) => series.reduce((sum, { values }) => sum + values[index], 0));
  const colors = new Map(categories.map(({ name, color }) => [name, color]));
  const categoryAxis = {
    type: 'category',
    data: categories.map(({ name }) => name),
    inverse: horizontal,
    axisTick: { show: false },
    axisLine: { show: !horizontal, lineStyle: { color: lineColor } },
    axisLabel: {
      // 間引いて表示すると番号がずれるため、名前で色を選ぶ。
      color: (name: string) => colors.get(name) ?? mutedColor,
      interval: 0,
      fontSize: 12,
      hideOverlap: true,
      // 幅を指定すると短い名前でも左が空くため、長い名前があるときだけ折り返す。
      ...(horizontal && categories.some(({ name }) => name.length > 8)
        ? { width: 112, overflow: 'break', lineHeight: 14 }
        : {}),
    },
  };
  const valueAxis = {
    type: 'value',
    minInterval: 1,
    axisLabel: { show: false },
    splitLine: { show: !horizontal, lineStyle: { color: lineColor, type: 'dashed' } },
  };
  return {
    ...baseOptions(),
    grid: {
      top: horizontal ? 4 : 24,
      right: horizontal ? 44 : 4,
      bottom: series.length > 1 ? 32 : 4,
      left: 4,
      outerBoundsMode: 'same',
      outerBoundsContain: 'axisLabel',
    },
    legend: series.length > 1 ? { ...legend, data: series.map(({ name }) => name) } : { show: false },
    tooltip: {
      ...tooltip,
      trigger: 'axis',
      axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(93, 95, 232, 0.07)' } },
      formatter: (items: readonly { dataIndex: number }[]) => {
        const index = items[0]?.dataIndex ?? 0;
        return tooltipHtml(
          `${categories[index].name} ${count(totals[index])}${unit}`,
          series.length > 1 ? series.map(({ name, color, values }) => ({ name, color, value: values[index] })) : [],
          unit,
        );
      },
    },
    xAxis: horizontal ? valueAxis : categoryAxis,
    yAxis: horizontal ? categoryAxis : valueAxis,
    series: [
      ...series.map(({ name, color, values }, seriesIndex) => ({
        name,
        type: 'bar',
        stack: 'total',
        barMaxWidth: horizontal ? 18 : 32,
        itemStyle: { color, borderColor: surfaceColor, borderWidth: series.length > 1 ? 1 : 0 },
        data: values.map((value, index) => ({
          value,
          // 積み重ねた棒の先端だけを丸くする。
          itemStyle: {
            borderRadius: series.slice(seriesIndex + 1).some(next => next.values[index] > 0)
              ? 0
              : horizontal
                ? [0, 4, 4, 0]
                : [4, 4, 0, 0],
          },
        })),
      })),
      {
        // 高さ0の棒を最後に積み、その上に合計を表示する。
        name: '合計',
        type: 'bar',
        stack: 'total',
        silent: true,
        data: totals.map(() => 0),
        label: {
          show: true,
          position: horizontal ? 'right' : 'top',
          color: textColor,
          fontSize: 12,
          fontWeight: 600,
          formatter: ({ dataIndex }: { dataIndex: number }) => count(totals[dataIndex]),
        },
      },
    ],
  };
}

/** 割合を示すドーナツ。凡例と人数は、隣に表示する数字で示す。 */
export function donutOptions(items: readonly { name: string; color: string; value: number }[], unit: string) {
  return {
    ...baseOptions(),
    tooltip: {
      ...tooltip,
      trigger: 'item',
      formatter: ({ dataIndex, percent }: { dataIndex: number; percent: number }) =>
        tooltipHtml(
          `${items[dataIndex].name} ${count(items[dataIndex].value)}${unit}（${Math.round(percent)}%）`,
          [],
          unit,
        ),
    },
    series: [
      {
        type: 'pie',
        radius: ['64%', '96%'],
        label: { show: false },
        emphasis: { scale: false },
        itemStyle: { borderColor: surfaceColor, borderWidth: 2, borderRadius: 4 },
        data: items.map(({ name, color, value }) => ({ name, value, itemStyle: { color } })),
      },
    ],
  } satisfies EChartsCoreOption;
}

const legend = {
  bottom: 0,
  icon: 'circle',
  itemWidth: 8,
  itemHeight: 8,
  itemGap: 16,
  // 項目を隠すと棒の先の合計と合わなくなるため、凡例は表示だけにする。
  selectedMode: false,
  textStyle: { color: mutedColor, fontSize: 12 },
};

const tooltip = {
  confine: true,
  backgroundColor: surfaceColor,
  borderColor: lineColor,
  padding: [8, 12],
  textStyle: { color: textColor, fontSize: 13 },
  extraCssText: 'border-radius: 12px; box-shadow: 0 8px 24px -12px rgb(27 27 34 / 30%);',
};

function baseOptions() {
  return {
    animation: !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    animationDuration: 500,
    textStyle: { fontFamily: "'Geist Variable', 'Noto Sans JP Variable', system-ui, sans-serif" },
  };
}

function tooltipHtml(
  title: string,
  items: readonly { name: string; color: string; value: number }[],
  unit: string,
): string {
  const rows = items.map(
    ({ name, color, value }) =>
      `<div style="display:flex;align-items:center;gap:6px">` +
      `<i style="width:8px;height:8px;border-radius:50%;background:${color}"></i>${escapeHtml(name)}` +
      `<span style="margin-inline-start:auto;padding-inline-start:16px">${count(value)}${unit}</span></div>`,
  );
  return `<b>${escapeHtml(title)}</b>${rows.join('')}`;
}

/** 吹き出しはHTMLとして表示されるため、店舗名などに含まれる記号を文字として扱う。 */
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
}

function count(value: number): string {
  return value.toLocaleString('ja-JP');
}
