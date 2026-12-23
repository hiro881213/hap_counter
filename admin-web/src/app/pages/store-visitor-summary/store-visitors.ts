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
