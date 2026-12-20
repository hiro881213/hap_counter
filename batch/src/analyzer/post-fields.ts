import type { AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate } from '../shared/business-date.ts';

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

const japanOffsetMs = 9 * 60 * 60 * 1000;

/** 日本時間の年月日・時分秒の文字列から日時を返す。存在しない日時は null にする。 */
export function japanTime(
  year: string,
  month: string,
  day: string,
  hour: string,
  minute: string,
  second = '00',
): Date | null {
  const local = new Date(Date.UTC(+year, +month - 1, +day, +hour, +minute, +second));
  // Date.UTC が補正した存在しない日付は採用しない。
  if (local.getUTCMonth() !== +month - 1 || local.getUTCDate() !== +day || +hour > 23 || +minute > 59 || +second > 59) {
    return null;
  }
  return new Date(local.getTime() - japanOffsetMs);
}

export function isNewerNo(internalNo: string, latestSavedNo: string): boolean {
  return BigInt(internalNo) > BigInt(latestSavedNo);
}

/** 登録済みの最大の投稿Noより新しく、取得日付（5:00区切り）の投稿かを返す。範囲を省略した条件は問わない。 */
export function isInRange(
  { internalNo, postedAt }: Pick<BbsPost, 'internalNo' | 'postedAt'>,
  { targetDate, latestSavedNo }: AnalysisRange,
): boolean {
  if (latestSavedNo && !isNewerNo(internalNo, latestSavedNo)) return false;
  return !targetDate || (!!postedAt && businessDate(postedAt) === targetDate);
}

/**
 * 来店予告掲示板（RED DRAGON本店2・ESZ・KURONEKO など同じ仕組みの掲示板）の投稿日時を読む。
 * 掲示板に投稿Noがないため、新しい投稿ほど大きくなる投稿日時のミリ秒で代用する。
 */
export function parseVisitTime(timestamp: unknown): { postedAt: Date; internalNo: string } {
  const postedAt = new Date(typeof timestamp === 'string' ? timestamp : Number.NaN);
  return { postedAt, internalNo: parseInternalNo(String(postedAt.getTime())) };
}

interface VisitFields {
  name: unknown;
  gender: unknown;
  comment: unknown;
  timestamp: unknown;
}

/** 来店予告掲示板の投稿を変換する。店舗のお知らせと除外投稿者の投稿は undefined を返す。 */
export function parseVisitPost(
  { name, gender, comment, timestamp }: VisitFields,
  excludedAuthors: readonly string[],
): BbsPost | undefined {
  // 店舗からのお知らせ（KURONEKO は staff_announcement）は来店予告ではないため、除外投稿者名の設定にかかわらず対象外とする。
  if (gender === 'staff' || gender === 'staff_announcement') return undefined;
  const authorName = eligibleAuthor(name, excludedAuthors);
  if (!authorName) return undefined;
  if (typeof comment !== 'string') throw new Error('掲示板の本文が取得できません。');
  return {
    ...parseVisitTime(timestamp),
    authorName,
    authorType: parseGender(gender),
    // 掲示板にタイトルはない。
    title: '',
    content: comment,
  };
}
