import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchRedDragonHonten2 } from './red-dragon-honten-2.ts';

async function requestedQuery(targetDate?: string) {
  let query: any;
  const pages = await fetchRedDragonHonten2(async (url, json) => {
    assert.equal(new URL(url).hostname, 'firestore.googleapis.com');
    query = JSON.parse(json).structuredQuery;
    return '[]';
  }, targetDate);
  assert.deepEqual(pages, ['[]']);
  const filters = query.where.compositeFilter.filters.map(({ fieldFilter: { field, op, value } }: any) => [
    field.fieldPath,
    op,
    Object.values(value)[0],
  ]);
  return { filters, limit: query.limit };
}

const storeFilter = ['store', 'EQUAL', 'reddragon_honten'];

test('取得日付を省略すると、本店の最新の投稿だけを取得する', async () => {
  assert.deepEqual(await requestedQuery(), { filters: [storeFilter], limit: 20 });
});

test('取得日付を指定すると、日本時間の5:00から翌日の5:00より前までの本店の投稿を件数の上限なしで取得する', async () => {
  assert.deepEqual(await requestedQuery('2026-12-16'), {
    filters: [
      storeFilter,
      ['timestamp', 'GREATER_THAN_OR_EQUAL', '2026-12-15T20:00:00.000Z'],
      ['timestamp', 'LESS_THAN', '2026-12-16T20:00:00.000Z'],
    ],
    limit: undefined,
  });
});
