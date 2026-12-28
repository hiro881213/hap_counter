import * as v from 'valibot';
import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate } from '../shared/business-date.ts';
import { parseShape } from '../shared/parse-shape.ts';
import { isInRange, parseVisitPost, parseVisitTime, visitFieldsSchema } from './post-fields.ts';

// 掲示板のHTMLには投稿が含まれず、Firestore も直接は読めないため、ページ内のスクリプトと同じ API から取得する。
// API は新しい順に最大100件を返し、それより古い投稿の取得や日付での絞り込みには対応していない。
// 掲示板の画面もこの100件を20件ずつ表示しているだけで、ページめくりで古い投稿は取得できない。
export const eszLimit = 100;
const visitsUrl = `https://asia-northeast1-visit-announcement.cloudfunctions.net/getEszOsakaVisits?limit=${eszLimit}`;

export async function fetchEsz(access: AccessBbs): Promise<string[]> {
  return [await access(visitsUrl)];
}

const visitsSchema = v.object({ success: v.literal(true), data: v.array(visitFieldsSchema) });

/** 取得した最新の投稿を、取得日付または登録済みの最大の投稿Noで絞り込む。 */
export function parseEsz(
  json: string,
  excludedAuthors: readonly string[],
  { targetDate, latestSavedNo }: AnalysisRange = {},
): BbsPost[] {
  const { data: rawPosts } = parseShape(visitsSchema, JSON.parse(json), '掲示板の投稿データの形式が不正です。');

  if (targetDate && rawPosts.length >= eszLimit) {
    // 取得できた最も古い投稿がその日以降なら、その日の投稿をすべて取得できたとは限らない。
    const oldest = Math.min(...rawPosts.map(post => parseVisitTime(post.timestamp).postedAt.getTime()));
    if (businessDate(new Date(oldest)) >= targetDate) {
      throw new Error(`掲示板から取得できる最新${eszLimit}件に、${targetDate} の投稿がすべては含まれていません。`);
    }
  }

  return rawPosts.flatMap(raw => {
    const post = parseVisitPost(raw, excludedAuthors);
    return post?.postedAt && isInRange(post, { targetDate, latestSavedNo }) ? [post] : [];
  });
}
