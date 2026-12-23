import { describe, expect, it } from 'vitest';
import { donutOptions, stackedBarOptions } from './chart-options';

/** 確認する設定だけの型 */
interface BarOptions {
  series: {
    data: { itemStyle: { borderRadius: number | number[] } }[];
    label: { formatter: (item: { dataIndex: number }) => string };
  }[];
  tooltip: { formatter: (items: { dataIndex: number }[]) => string };
}

function options(names: readonly string[], values: readonly (readonly number[])[]) {
  return stackedBarOptions({
    categories: names.map(name => ({ name })),
    series: values.map((items, index) => ({ name: `系列${index + 1}`, color: '#000', values: items })),
    unit: '人',
  }) as unknown as BarOptions;
}

describe('stackedBarOptions', () => {
  it('棒の先に内訳の合計を表示する', () => {
    const { series } = options(
      ['A', 'B'],
      [
        [1000, 1],
        [200, 0],
      ],
    );
    const label = series.at(-1)!.label.formatter;
    expect([label({ dataIndex: 0 }), label({ dataIndex: 1 })]).toEqual(['1,200', '1']);
  });

  it('積み重ねた棒の先端だけを丸くする', () => {
    const { series } = options(
      ['A', 'B'],
      [
        [1, 1],
        [1, 0],
      ],
    );
    const radius = (index: number) => series[index].data.map(item => item.itemStyle.borderRadius);
    expect(radius(0)).toEqual([0, [4, 4, 0, 0]]);
  });

  it('吹き出しに出す名前のHTMLを文字として扱う', () => {
    const { tooltip } = options(['<img src=x>'], [[1], [2]]);
    const html = tooltip.formatter([{ dataIndex: 0 }]);
    expect(html).not.toContain('<img');
    expect(html).toContain('3人');
  });

  it('名前を間引いて表示しても、指定した名前に色を付ける', () => {
    const { xAxis } = stackedBarOptions({
      categories: [{ name: '金' }, { name: '土', color: '#00f' }],
      series: [{ name: '人数', color: '#000', values: [1, 2] }],
      unit: '人',
    }) as unknown as { xAxis: { axisLabel: { color: (name: string, index: number) => string } } };
    expect(xAxis.axisLabel.color('土', 0)).toBe('#00f');
    expect(xAxis.axisLabel.color('金', 1)).not.toBe('#00f');
  });
});

describe('donutOptions', () => {
  it('吹き出しに人数と割合を表示する', () => {
    const { tooltip } = donutOptions([{ name: '男性', color: '#000', value: 1200 }], '人');
    expect(tooltip.formatter({ dataIndex: 0, percent: 66.67 })).toBe('<b>男性 1,200人（67%）</b>');
  });
});
