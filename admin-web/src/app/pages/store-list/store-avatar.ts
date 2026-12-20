import type { HappingBar } from './store-record';

/** 頭文字アイコンの色の数。色相は store-list.scss の data-tone ごとに決める。 */
export const avatarToneCount = 8;

type AvatarStore = Pick<HappingBar, 'id' | 'name' | 'identifier'>;

/**
 * 頭文字アイコンの文字。かなは記号に見えやすいため、識別子（ローマ字）の最初の英数字を優先し、
 * 識別子に英数字がなければ店舗名の最初の文字を大文字にして使う。
 */
export function storeInitial(store: AvatarStore): string {
  const fromIdentifier = store.identifier?.match(/[A-Za-z0-9]/)?.[0];
  return (fromIdentifier ?? [...store.name.trim()][0] ?? '?').toUpperCase();
}

/**
 * 店舗IDごとの頭文字アイコンの色（0〜avatarToneCount-1）。識別子（なければ店舗名）のハッシュで色を決め、
 * ほかの店舗と重なる場合は空いている次の色にずらす。全色を使い切ったら、また全色を空きとして割り当てる。
 * 並び順に左右されないよう、識別子の順に割り当てる。
 */
export function assignAvatarTones(stores: readonly AvatarStore[]): ReadonlyMap<string, number> {
  const key = (store: AvatarStore) => store.identifier || store.name;
  const ordered = [...stores].sort((a, b) => key(a).localeCompare(key(b)) || a.id.localeCompare(b.id));
  const tones = new Map<string, number>();
  let used = new Set<number>();
  for (const store of ordered) {
    if (used.size === avatarToneCount) used = new Set();
    let tone = fnv1a(key(store)) % avatarToneCount;
    while (used.has(tone)) tone = (tone + 1) % avatarToneCount;
    used.add(tone);
    tones.set(store.id, tone);
  }
  return tones;
}

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
  return hash;
}
