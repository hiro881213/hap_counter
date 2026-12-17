import { businessDateRange } from '../shared/business-date.ts';

// 掲示板のHTMLには投稿が含まれないため、ページ内のスクリプトと同じ Firestore から投稿を読み取る。
const queryUrl =
  'https://firestore.googleapis.com/v1/projects/visit-announcement/databases/(default)/documents:runQuery';
const latestLimit = 20;

const filter = (fieldPath: string, op: string, value: Record<string, string>) => ({
  fieldFilter: { field: { fieldPath }, op, value },
});

/** 取得日付を指定した場合はその日の全投稿、省略した場合は最新の投稿を、新しい順のJSONで返す。 */
export async function fetchRedDragonHonten2(
  access: (url: string, json: string) => Promise<string>,
  targetDate?: string,
): Promise<string[]> {
  // 同じコレクションに他店の投稿も入っているため、店舗で絞り込む。
  const filters = [filter('store', 'EQUAL', { stringValue: 'reddragon_honten' })];
  if (targetDate) {
    const { start, end } = businessDateRange(targetDate);
    filters.push(
      filter('timestamp', 'GREATER_THAN_OR_EQUAL', { timestampValue: start.toISOString() }),
      filter('timestamp', 'LESS_THAN', { timestampValue: end.toISOString() }),
    );
  }
  const structuredQuery = {
    from: [{ collectionId: 'visits' }],
    where: { compositeFilter: { op: 'AND', filters } },
    orderBy: [{ field: { fieldPath: 'timestamp' }, direction: 'DESCENDING' }],
    ...(!targetDate && { limit: latestLimit }),
  };
  return [await access(queryUrl, JSON.stringify({ structuredQuery }))];
}

export function assertRedDragonHonten2(json: string): void {
  if (!Array.isArray(JSON.parse(json))) throw new Error('掲示板の投稿データの形式が不正です。');
}
