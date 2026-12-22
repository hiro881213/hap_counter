import { mdiAccountQuestion, mdiFaceMan, mdiFaceWoman, mdiHeart } from '@mdi/js';
import type { BbsPost, BbsVisit } from './store-record';

export const postAvatars = {
  MAN: { label: '男性', path: mdiFaceMan, color: '#32689f' },
  WOMAN: { label: '女性', path: mdiFaceWoman, color: '#aa406b' },
  CAPPLE: { label: 'カップル', path: mdiHeart, color: '#7651a0' },
  OTHER: { label: '謎の人', path: mdiAccountQuestion, color: '#626e7a' },
} satisfies Record<BbsPost['authorType'], { label: string; path: string; color: string }>;

export const visitGroups = [
  { ...postAvatars.MAN, key: 'maleCount' },
  { ...postAvatars.WOMAN, key: 'femaleCount' },
  { ...postAvatars.OTHER, label: '不明', key: 'unknownGenderCount' },
] as const;

export type VisitGroupCounts = Pick<BbsVisit, (typeof visitGroups)[number]['key']>;

/** 合計・男性・女性・不明の順に並べた人数。人数が分からない間は undefined にする。 */
export function visitItems(counts: VisitGroupCounts | null | undefined) {
  const groups = visitGroups.map(group => ({ ...group, count: counts?.[group.key] }));
  const total = counts && groups.reduce((sum, group) => sum + (group.count ?? 0), 0);
  return [{ key: 'total', label: '合計', path: null, color: null, count: total }, ...groups];
}
