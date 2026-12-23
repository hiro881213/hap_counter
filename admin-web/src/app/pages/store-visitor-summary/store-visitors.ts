import type { components } from '../../../../../api-types/schema';
import { postAvatars } from '../store-list/post-avatars';
import { maleRatio } from './visit-totals';

export type StoreVisitor = Readonly<components['schemas']['StoreVisitorInfo']>;
export type VisitorType = StoreVisitor['authorType'];
/** LATEST は最後の来店が新しい順、FREQUENT は来店日数が多い順。 */
export type VisitorOrder = 'LATEST' | 'FREQUENT';

const visitorTypes = Object.keys(postAvatars) as VisitorType[];

/** 来店者がいる種類だけを、男性・女性・カップル・謎の人の順に返す。 */
export function visitorTypeCounts(visitors: readonly StoreVisitor[]) {
  return visitorTypes
    .map(type => ({ type, label: postAvatars[type].label, count: countType(visitors, type) }))
    .filter(({ count }) => count > 0);
}

/** 来店者全員の概要。来店者がいないときは null にする。 */
export function visitorOverview(visitors: readonly StoreVisitor[]) {
  if (!visitors.length) return null;
  const dates = visitors.flatMap(visitor => visitor.visitDates).sort();
  const repeaters = visitors.filter(visitor => visitor.visitDates.length > 1).length;
  const male = countType(visitors, 'MAN');
  const female = countType(visitors, 'WOMAN');
  return {
    total: visitors.length,
    repeaters,
    repeaterRatio: repeaters / visitors.length,
    firstDate: dates.at(0),
    lastDate: dates.at(-1),
    maleRatio: maleRatio(male, female),
    otherCount: visitors.length - male - female,
  };
}

/** 日ごとの来店者数を種類別に数える。最初の来店日から最後の来店日までの、直近の days 日を古い順に返す。 */
export function dailyVisitors(visitors: readonly StoreVisitor[], days: number) {
  const visits = new Map<string, VisitorType[]>();
  for (const { authorType, visitDates } of visitors) {
    for (const date of visitDates) visits.set(date, [...(visits.get(date) ?? []), authorType]);
  }
  const sorted = [...visits.keys()].sort();
  const dates: string[] = [];
  const first = sorted.at(0);
  // 来店者がいない日も0人として並べる。日付だけの文字列は UTC として読まれるため、UTC のまま1日ずつ戻る。
  for (let date = sorted.at(-1); first && date && date >= first && dates.length < days; date = previousDate(date)) {
    dates.unshift(date);
  }
  return {
    dates,
    series: visitorTypes
      .map(type => ({ type, values: dates.map(date => (visits.get(date) ?? []).filter(item => item === type).length) }))
      .filter(({ values }) => values.some(value => value > 0)),
  };
}

function previousDate(date: string): string {
  return new Date(Date.parse(date) - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** 種類と名前で絞り込む。来店日数が同じ来店者は、API が返す最後の来店が新しい順のまま並べる。 */
export function filterVisitors(
  visitors: readonly StoreVisitor[],
  { keyword, type, order }: { keyword: string; type: VisitorType | 'ALL'; order: VisitorOrder },
): readonly StoreVisitor[] {
  const search = searchText(keyword);
  const found = visitors.filter(
    visitor => (type === 'ALL' || visitor.authorType === type) && searchText(visitor.authorName).includes(search),
  );
  return order === 'FREQUENT' ? found.sort((a, b) => b.visitDates.length - a.visitDates.length) : found;
}

/** 来店日ごとの表示形式。年は先頭の日付と、直前の日付から年が変わったときだけ付ける。 */
export function visitDateLabels(dates: readonly string[]) {
  return dates.map((date, index) => ({
    date,
    format: date.slice(0, 4) === dates[index - 1]?.slice(0, 4) ? 'MM/dd' : 'yyyy/MM/dd',
  }));
}

function countType(visitors: readonly StoreVisitor[], type: VisitorType): number {
  return visitors.filter(visitor => visitor.authorType === type).length;
}

/** 全角と半角、大文字と小文字、ひらがなとカタカナを区別せずに探す。 */
function searchText(text: string): string {
  return text
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60));
}
