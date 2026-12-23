import { formatDate } from '@angular/common';
import type { EChartsCoreOption } from 'echarts/core';
import { type ChartCategory, stackedBarOptions } from '../../shared/chart/chart-options';
import { visitGroups, type VisitGroupCounts } from '../store-list/post-avatars';
import { weekday } from './store-visit-summary';

/** グラフで使う、投稿者の種類ごとの色。_visit-overview.scss の棒と凡例の色にそろえる。 */
export const visitorColors = { MAN: '#3b7fd4', WOMAN: '#d64f86', CAPPLE: '#7651a0', OTHER: '#8a94a0' } as const;

export const visitGroupColors: Readonly<Record<keyof VisitGroupCounts, string>> = {
  maleCount: visitorColors.MAN,
  femaleCount: visitorColors.WOMAN,
  unknownGenderCount: visitorColors.OTHER,
};

const weekdayColors: Readonly<Record<string, string>> = { 土: '#2563a8', 日: '#b4233f' };

/** 日付の軸の項目。曜日を下の行に添え、土日は一覧と同じ色にする。 */
export function dateCategory(date: string): ChartCategory {
  const day = weekday(date);
  return { name: `${formatDate(date, 'M/d', 'en-US')}\n(${day})`, color: weekdayColors[day] };
}

/** 男性・女性・不明を積み重ねた来店人数。不明は、1人以上いるときだけ含める。 */
export function visitBarOptions(
  items: readonly { category: ChartCategory; counts: VisitGroupCounts }[],
  horizontal = false,
): EChartsCoreOption {
  return stackedBarOptions({
    categories: items.map(({ category }) => category),
    series: visitGroups
      .map(({ key, label }) => ({
        name: label,
        color: visitGroupColors[key],
        values: items.map(({ counts }) => counts[key]),
      }))
      .filter(({ values }, index) => index < 2 || values.some(value => value > 0)),
    unit: '人',
    horizontal,
  });
}
