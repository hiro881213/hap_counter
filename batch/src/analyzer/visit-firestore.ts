import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { businessDateRange } from '../shared/business-date.ts';
import { parseVisitPost } from './post-fields.ts';

// 来店予告掲示板（RED DRAGON本店2・KURONEKO など）は、HTMLに投稿が含まれないため、
// ページ内のスクリプトと同じ Firestore の visits コレクションから投稿を読み取る。
const latestLimit = 20;

type FieldFilter = { fieldFilter: { field: { fieldPath: string }; op: string; value: Record<string, string> } };

export const fieldFilter = (fieldPath: string, op: string, value: Record<string, string>): FieldFilter => ({
  fieldFilter: { field: { fieldPath }, op, value },
});

export const firestoreQueryUrl = (projectId: string) =>
  `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:runQuery`;

/**
 * 取得日付を指定した場合はその日の全投稿、登録済みの最大の投稿Noを指定した場合はそれより新しい全投稿、
 * どちらもない場合は最新の投稿を、新しい順のJSONで返す。storeFilters は掲示板ごとの絞り込み条件。
 */
export async function fetchVisitFirestore(
  access: AccessBbs,
  queryUrl: string,
  storeFilters: readonly FieldFilter[],
  { targetDate, latestSavedNo }: AnalysisRange,
): Promise<string[]> {
  const filters = [...storeFilters];
  let limit: number | undefined;
  if (targetDate) {
    const { start, end } = businessDateRange(targetDate);
    filters.push(
      fieldFilter('timestamp', 'GREATER_THAN_OR_EQUAL', { timestampValue: start.toISOString() }),
      fieldFilter('timestamp', 'LESS_THAN', { timestampValue: end.toISOString() }),
    );
  } else if (latestSavedNo) {
    // 投稿Noは投稿日時のミリ秒なので、日時に戻して絞り込む。
    const savedAt = new Date(Number(latestSavedNo)).toISOString();
    filters.push(fieldFilter('timestamp', 'GREATER_THAN', { timestampValue: savedAt }));
  } else {
    limit = latestLimit;
  }
  const structuredQuery = {
    from: [{ collectionId: 'visits' }],
    // 条件のない compositeFilter は受け付けられないため、条件がなければ絞り込まない。
    where: filters.length ? { compositeFilter: { op: 'AND', filters } } : undefined,
    orderBy: [{ field: { fieldPath: 'timestamp' }, direction: 'DESCENDING' }],
    limit,
  };
  return [await access(queryUrl, JSON.stringify({ structuredQuery }))];
}

type FirestoreValue = { stringValue?: unknown; timestampValue?: unknown } | undefined;

/** Firestore の投稿を変換する。 */
export function parseVisitFirestore(json: string, excludedAuthors: readonly string[]): BbsPost[] {
  const results: unknown = JSON.parse(json);
  if (!Array.isArray(results)) throw new Error('掲示板の投稿データの形式が不正です。');

  // 該当する投稿がない場合は、document のない結果が1件返る。
  return results.flatMap(({ document }) => {
    if (!document) return [];
    const { name, gender, comment, timestamp }: Record<string, FirestoreValue> = document.fields ?? {};
    const post = parseVisitPost(
      {
        name: name?.stringValue,
        gender: gender?.stringValue,
        comment: comment?.stringValue,
        timestamp: timestamp?.timestampValue,
      },
      excludedAuthors,
    );
    return post ? [post] : [];
  });
}
