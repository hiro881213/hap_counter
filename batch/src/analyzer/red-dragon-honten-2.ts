import type { AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { businessDateRange } from '../shared/business-date.ts';
import { eligibleAuthor, parseInternalNo } from './post-fields.ts';

// 掲示板のHTMLには投稿が含まれないため、ページ内のスクリプトと同じ Firestore から投稿を読み取る。
const queryUrl =
  'https://firestore.googleapis.com/v1/projects/visit-announcement/databases/(default)/documents:runQuery';
const latestLimit = 20;

const filter = (fieldPath: string, op: string, value: Record<string, string>) => ({
  fieldFilter: { field: { fieldPath }, op, value },
});

/**
 * 取得日付を指定した場合はその日の全投稿、登録済みの最大の投稿Noを指定した場合はそれより新しい全投稿、
 * どちらもない場合は最新の投稿を、新しい順のJSONで返す。
 */
export async function fetchRedDragonHonten2(
  access: (url: string, json: string) => Promise<string>,
  { targetDate, latestSavedNo }: AnalysisRange,
): Promise<string[]> {
  // 同じコレクションに他店の投稿も入っているため、店舗で絞り込む。
  const filters = [filter('store', 'EQUAL', { stringValue: 'reddragon_honten' })];
  if (targetDate) {
    const { start, end } = businessDateRange(targetDate);
    filters.push(
      filter('timestamp', 'GREATER_THAN_OR_EQUAL', { timestampValue: start.toISOString() }),
      filter('timestamp', 'LESS_THAN', { timestampValue: end.toISOString() }),
    );
  } else if (latestSavedNo) {
    // 投稿Noは投稿日時のミリ秒なので、日時に戻して絞り込む。
    const savedAt = new Date(Number(latestSavedNo)).toISOString();
    filters.push(filter('timestamp', 'GREATER_THAN', { timestampValue: savedAt }));
  }
  const structuredQuery = {
    from: [{ collectionId: 'visits' }],
    where: { compositeFilter: { op: 'AND', filters } },
    orderBy: [{ field: { fieldPath: 'timestamp' }, direction: 'DESCENDING' }],
    ...(!targetDate && !latestSavedNo && { limit: latestLimit }),
  };
  return [await access(queryUrl, JSON.stringify({ structuredQuery }))];
}

type FirestoreValue = { stringValue?: unknown; timestampValue?: unknown } | undefined;

export function parseRedDragonHonten2(json: string, excludedAuthors: readonly string[]): BbsPost[] {
  const results: unknown = JSON.parse(json);
  if (!Array.isArray(results)) throw new Error('掲示板の投稿データの形式が不正です。');

  const posts: BbsPost[] = [];
  for (const { document } of results) {
    // 該当する投稿がない場合は、document のない結果が1件返る。
    if (!document) continue;
    const { name, gender, comment, timestamp }: Record<string, FirestoreValue> = document.fields ?? {};
    // 店舗からのお知らせは来店予告ではないため、除外投稿者名の設定にかかわらず対象外とする。
    if (gender?.stringValue === 'staff') continue;
    const authorName = eligibleAuthor(name?.stringValue, excludedAuthors);
    if (!authorName) continue;

    const content = comment?.stringValue;
    if (typeof content !== 'string') throw new Error('掲示板の本文が取得できません。');
    const postedAt = new Date(typeof timestamp?.timestampValue === 'string' ? timestamp.timestampValue : Number.NaN);
    posts.push({
      // 掲示板に投稿Noがないため、新しい投稿ほど大きくなる投稿日時のミリ秒で代用する。
      internalNo: parseInternalNo(String(postedAt.getTime())),
      authorName,
      authorType: parseGender(gender?.stringValue),
      postedAt,
      // 掲示板にタイトルはない。
      title: '',
      content,
    });
  }
  return posts;
}

function parseGender(gender: unknown): BbsPost['authorType'] {
  switch (gender) {
    case 'male':
      return 'MAN';
    case 'female':
      return 'WOMAN';
    case 'couple':
      return 'CAPPLE';
    default:
      return 'OTHER';
  }
}
