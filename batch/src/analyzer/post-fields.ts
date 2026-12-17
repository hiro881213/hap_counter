import type { BbsPost } from '../model/bbs-post.ts';

export function eligibleAuthor(value: unknown, excludedAuthors: readonly string[]): string | undefined {
  if (typeof value !== 'string' || !value.trim()) throw new Error('掲示板の投稿者名が取得できません。');
  return excludedAuthors.some(name => value.includes(name)) ? undefined : value;
}

// NUMERIC(16, 0) は安全な整数の範囲を超えるため文字列のまま扱う。
export function parseInternalNo(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{1,16}$/.test(value)) throw new Error('掲示板内番号が不正です。');
  return value;
}

export function parseGender(gender: unknown): BbsPost['authorType'] {
  switch (gender) {
    case '男性':
    case 'male':
      return 'MAN';
    case '女性':
    case 'female':
      return 'WOMAN';
    case 'カップル':
    case 'couple':
      return 'CAPPLE';
    default:
      return 'OTHER';
  }
}
