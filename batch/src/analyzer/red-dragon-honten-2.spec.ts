import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AnalysisRange } from '../model/bbs-analytics.ts';
import { fetchRedDragonHonten2, parseRedDragonHonten2 } from './red-dragon-honten-2.ts';

async function requestedQuery(range: AnalysisRange) {
  let query: any;
  const pages = await fetchRedDragonHonten2(async (url, json) => {
    assert.equal(new URL(url).hostname, 'firestore.googleapis.com');
    query = JSON.parse(json ?? '').structuredQuery;
    return '[]';
  }, range);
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
  assert.deepEqual(await requestedQuery({}), { filters: [storeFilter], limit: 20 });
});

test('取得日付を指定すると、日本時間の5:00から翌日の5:00より前までの本店の投稿を件数の上限なしで取得する', async () => {
  assert.deepEqual(await requestedQuery({ targetDate: '2026-12-16' }), {
    filters: [
      storeFilter,
      ['timestamp', 'GREATER_THAN_OR_EQUAL', '2026-12-15T20:00:00.000Z'],
      ['timestamp', 'LESS_THAN', '2026-12-16T20:00:00.000Z'],
    ],
    limit: undefined,
  });
});

test('登録済みの投稿Noを指定すると、その投稿日時より新しい本店の投稿を件数の上限なしで取得する', async () => {
  const latestSavedNo = String(Date.parse('2026-12-17T20:10:50.363+09:00'));
  assert.deepEqual(await requestedQuery({ latestSavedNo }), {
    filters: [storeFilter, ['timestamp', 'GREATER_THAN', '2026-12-17T11:10:50.363Z']],
    limit: undefined,
  });
});

const post = (gender: string, name = '山田', timestampValue = '2026-12-17T11:10:50.363Z') => ({
  document: {
    fields: {
      name: { stringValue: name },
      gender: { stringValue: gender },
      comment: { stringValue: '今から\n行きます' },
      timestamp: { timestampValue },
      reply: { nullValue: null },
    },
  },
});

test('投稿日時のミリ秒を投稿Noとし、タイトルは空、本文の改行は保持する', () => {
  assert.deepEqual(parseRedDragonHonten2(JSON.stringify([post('male')]), []), [
    {
      internalNo: String(Date.parse('2026-12-17T11:10:50.363Z')),
      authorName: '山田',
      authorType: 'MAN',
      postedAt: new Date('2026-12-17T20:10:50.363+09:00'),
      title: '',
      content: '今から\n行きます',
    },
  ]);
});

test('投稿者タイプを変換し、店舗のお知らせと除外投稿者を対象外とする', () => {
  const json = JSON.stringify([
    ...['male', 'female', 'couple', 'group', 'unknown'].map(gender => post(gender)),
    post('staff', 'お店'),
    post('male', '常連の店長'),
  ]);
  assert.deepEqual(
    parseRedDragonHonten2(json, ['店長']).map(({ authorType }) => authorType),
    ['MAN', 'WOMAN', 'CAPPLE', 'OTHER', 'OTHER'],
  );
});

test('該当する投稿がなければ空とし、形式や必須項目が不正ならエラーにする', () => {
  assert.deepEqual(parseRedDragonHonten2('[{"readTime":"2026-12-17T14:42:33Z"}]', []), []);
  for (const [json, error] of [
    ['{"error":{}}', /形式が不正/],
    [JSON.stringify([post('male', ' ')]), /投稿者名/],
    [JSON.stringify([post('male', '山田', '不明')]), /番号が不正/],
    [JSON.stringify([{ document: { fields: { name: { stringValue: '山田' } } } }]), /本文/],
  ] as const) {
    assert.throws(() => parseRedDragonHonten2(json, []), error);
  }
});
