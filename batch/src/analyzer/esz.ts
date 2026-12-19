import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate } from '../shared/business-date.ts';
import { eligibleAuthor, parseGender, parseInternalNo } from './post-fields.ts';

// 掲示板のHTMLには投稿が含まれず、Firestore も直接は読めないため、ページ内のスクリプトと同じ API から取得する。
// API は新しい順に最大100件を返し、それより古い投稿や日付での絞り込みには対応していない。
export const eszLimit = 100;
const visitsUrl = `https://asia-northeast1-visit-announcement.cloudfunctions.net/getEszOsakaVisits?limit=${eszLimit}`;

export async function fetchEsz(access: AccessBbs): Promise<string[]> {
  return [await access(visitsUrl)];
}

type RawPost = Record<string, unknown> | null;

/** 取得した最新の投稿から、取得日付または登録済みの最大の投稿Noで対象を絞り込む。 */
export function parseEsz(
  json: string,
  excludedAuthors: readonly string[],
  { targetDate, latestSavedNo }: AnalysisRange = {},
): BbsPost[] {
  const { success, data } = JSON.parse(json) ?? {};
  if (success !== true || !Array.isArray(data)) throw new Error('掲示板の投稿データの形式が不正です。');

  const posts: BbsPost[] = [];
  let oldest: Date | undefined;
  for (const post of data as RawPost[]) {
    const postedAt = new Date(typeof post?.timestamp === 'string' ? post.timestamp : Number.NaN);
    // 掲示板に投稿Noがないため、新しい投稿ほど大きくなる投稿日時のミリ秒で代用する。
    const internalNo = parseInternalNo(String(postedAt.getTime()));
    if (!oldest || postedAt < oldest) oldest = postedAt;
    // 店舗からのお知らせは来店予告ではないため、除外投稿者名の設定にかかわらず対象外とする。
    if (post?.gender === 'staff') continue;
    const authorName = eligibleAuthor(post?.name, excludedAuthors);
    if (!authorName) continue;
    if (latestSavedNo && BigInt(internalNo) <= BigInt(latestSavedNo)) continue;
    if (targetDate && businessDate(postedAt) !== targetDate) continue;

    const content = post?.comment;
    if (typeof content !== 'string') throw new Error('掲示板の本文が取得できません。');
    posts.push({
      internalNo,
      authorName,
      authorType: parseGender(post?.gender),
      postedAt,
      // 掲示板にタイトルはない。
      title: '',
      content,
    });
  }

  // 取得できた最も古い投稿がその日以降なら、その日の投稿をすべて取得できたとは限らない。
  if (targetDate && oldest && data.length >= eszLimit && businessDate(oldest) >= targetDate) {
    throw new Error(`掲示板から取得できる最新${eszLimit}件に、${targetDate} の投稿がすべては含まれていません。`);
  }
  return posts;
}
