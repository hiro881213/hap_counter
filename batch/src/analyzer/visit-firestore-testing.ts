// Firestore を読む掲示板のテストで使う補助処理。テストファイルではないため、テストとしては実行されない。
import assert from 'node:assert/strict';
import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';

interface StructuredQuery {
  from: unknown;
  orderBy: unknown;
  where?: {
    compositeFilter: {
      op: string;
      filters: { fieldFilter: { field: { fieldPath: string }; op: string; value: Record<string, string> } }[];
    };
  };
  limit?: number;
}

/** 掲示板の取得処理が送る Firestore のURLと、絞り込み条件・件数の上限を返す。 */
export async function requestedQuery(
  fetch: (access: AccessBbs, range: AnalysisRange) => Promise<string[]>,
  range: AnalysisRange,
) {
  let url = '';
  let query: StructuredQuery | undefined;
  const pages = await fetch(async (requested, body) => {
    url = requested;
    query = JSON.parse(String(body ?? '')).structuredQuery;
    return '[]';
  }, range);
  assert.deepEqual(pages, ['[]']);
  assert.ok(query);
  assert.deepEqual(query.from, [{ collectionId: 'visits' }]);
  assert.deepEqual(query.orderBy, [{ field: { fieldPath: 'timestamp' }, direction: 'DESCENDING' }]);
  if (query.where) assert.equal(query.where.compositeFilter.op, 'AND');
  const filters = query.where?.compositeFilter.filters.map(({ fieldFilter: { field, op, value } }) => [
    field.fieldPath,
    op,
    Object.values(value)[0],
  ]);
  return { url, filters, limit: query.limit };
}
