import { visitGroups, type VisitGroupCounts } from '../store-list/post-avatars';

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
