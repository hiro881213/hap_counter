import { visitGroups, type VisitGroupCounts } from '../store-list/post-avatars';

/** 来店情報や集計がないときの人数 */
export const noVisitors: VisitGroupCounts = { maleCount: 0, femaleCount: 0, unknownGenderCount: 0 };

export function visitTotal(counts: VisitGroupCounts): number {
  return visitGroups.reduce((sum, { key }) => sum + counts[key], 0);
}

export function sumVisits(counts: readonly VisitGroupCounts[]): VisitGroupCounts {
  const sum = (key: keyof VisitGroupCounts) => counts.reduce((total, count) => total + count[key], 0);
  return {
    maleCount: sum('maleCount'),
    femaleCount: sum('femaleCount'),
    unknownGenderCount: sum('unknownGenderCount'),
  };
}

/** 男性と女性の合計に占める男性の割合。どちらもいないときは null にする。 */
export function maleRatio(male: number, female: number): number | null {
  return male + female ? male / (male + female) : null;
}

/** 男性と女性の合計に占める女性の割合。不明は含めず、どちらもいないときは null にする。 */
export function femaleRatio({ maleCount, femaleCount }: VisitGroupCounts): number | null {
  return maleCount + femaleCount ? femaleCount / (maleCount + femaleCount) : null;
}

/** 0人の日も含めて割る。 */
export function averageVisits(counts: readonly VisitGroupCounts[]): VisitGroupCounts {
  const { maleCount, femaleCount, unknownGenderCount } = sumVisits(counts);
  return {
    maleCount: maleCount / counts.length,
    femaleCount: femaleCount / counts.length,
    unknownGenderCount: unknownGenderCount / counts.length,
  };
}

/** 1マスに表示する合計と内訳。0人の日は合計だけにし、不明は人数があるときだけ内訳に含める。 */
export function visitCell(counts: VisitGroupCounts) {
  const total = visitTotal(counts);
  const groups = visitGroups
    .map(group => ({ ...group, count: counts[group.key] }))
    .filter(({ key, count }) => total > 0 && (key !== 'unknownGenderCount' || count > 0));
  return { total, groups };
}
