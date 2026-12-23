import { describe, expect, it } from 'vitest';
import { stackedBarOptions } from './chart-options';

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
});
