import * as v from 'valibot';
import type { AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { addDays, businessDate } from '../shared/business-date.ts';
import { parseShape } from '../shared/parse-shape.ts';

/** 投稿者名が未入力の投稿に使う名前。 */
export const anonymousName = '名無し';

const authorSchema = v.pipe(
  v.string(),
  v.check(name => !!name.trim()),
);

export function eligibleAuthor(value: unknown, excludedAuthors: readonly string[]): string | undefined {
  const author = parseShape(authorSchema, value, '掲示板の投稿者名が取得できません。');
  return excludedAuthors.some(name => author.includes(name)) ? undefined : author;
}

// NUMERIC(16, 0) は安全な整数の範囲を超えるため文字列のまま扱う。
const internalNoSchema = v.pipe(v.string(), v.regex(/^\d{1,16}$/));

export function parseInternalNo(value: unknown): string {
  return parseShape(internalNoSchema, value, '掲示板内番号が不正です。');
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

/** 性別の欄がない掲示板で、投稿者名に書かれた「♂」「♀」から投稿者タイプを判定する。 */
export function parseAuthorSymbol(authorName: string): BbsPost['authorType'] {
  const man = authorName.includes('♂');
  const woman = authorName.includes('♀');
  if (man && woman) return 'CAPPLE';
  if (man) return 'MAN';
  return woman ? 'WOMAN' : 'OTHER';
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
 * 来店日ごとに分かれた掲示板で、取得する来店日を古い順に返す。取得日付を省略した場合は前日・今日・翌日（5:00区切り）とする。
 * 営業終了までに付いた投稿と、前もって書き込まれた投稿も取得するため、前日と翌日を含める。
 */
export function visitDatesToFetch({ targetDate }: AnalysisRange, now: Date): string[] {
  const today = businessDate(now);
  return targetDate ? [targetDate] : [addDays(today, -1), today, addDays(today, 1)];
}

/**
 * 来店予告掲示板（RED DRAGON本店2・ESZ・KURONEKO など同じ仕組みの掲示板）の投稿日時を読む。
 * 掲示板に投稿Noがないため、新しい投稿ほど大きくなる投稿日時のミリ秒で代用する。
 */
export function parseVisitTime(timestamp: unknown): { postedAt: Date; internalNo: string } {
  const postedAt = new Date(typeof timestamp === 'string' ? timestamp : Number.NaN);
  return { postedAt, internalNo: parseInternalNo(String(postedAt.getTime())) };
}

/** 来店予告掲示板の投稿の項目。対象外の投稿は形が違っても失敗にしないよう、値は parseVisitPost で対象の投稿だけ検証する。 */
export const visitFieldsSchema = v.object({
  name: v.optional(v.unknown()),
  gender: v.optional(v.unknown()),
  comment: v.optional(v.unknown()),
  timestamp: v.optional(v.unknown()),
});

/** 来店予告掲示板の投稿を変換する。店舗のお知らせと除外投稿者の投稿は undefined を返す。 */
export function parseVisitPost(
  { name, gender, comment, timestamp }: v.InferOutput<typeof visitFieldsSchema>,
  excludedAuthors: readonly string[],
): BbsPost | undefined {
  // 店舗からのお知らせ（KURONEKO は staff_announcement）は来店予告ではないため、除外投稿者名の設定にかかわらず対象外とする。
  if (gender === 'staff' || gender === 'staff_announcement') return undefined;
  const authorName = eligibleAuthor(name, excludedAuthors);
  if (!authorName) return undefined;
  const content = parseShape(v.string(), comment, '掲示板の本文が取得できません。');
  return {
    ...parseVisitTime(timestamp),
    authorName,
    authorType: parseGender(gender),
    // 掲示板にタイトルはない。
    title: '',
    content,
  };
}
