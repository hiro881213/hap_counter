import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requestedQuery } from './visit-firestore-testing.ts';
import { createVisitFirestore, fieldFilter } from './visit-firestore.ts';

const url = 'https://firestore.googleapis.com/v1/projects/example-project/databases/(default)/documents:runQuery';
const { fetch, parse } = createVisitFirestore('example-project');
const storeFilter = ['store', 'EQUAL', 'example'];
const { fetch: fetchStore } = createVisitFirestore('example-project', [
  fieldFilter('store', 'EQUAL', { stringValue: 'example' }),
]);

test('取得日付を省略すると最新の20件を取得し、店舗の条件がなければ絞り込まない', async () => {
  assert.deepEqual(await requestedQuery(fetch, {}), { url, filters: undefined, limit: 20 });
  assert.deepEqual(await requestedQuery(fetchStore, {}), { url, filters: [storeFilter], limit: 20 });
});

test('取得日付を指定すると、日本時間の5:00から翌日の5:00より前までの投稿を件数の上限なしで取得する', async () => {
  const dateFilters = [
    ['timestamp', 'GREATER_THAN_OR_EQUAL', '2026-12-15T20:00:00.000Z'],
    ['timestamp', 'LESS_THAN', '2026-12-16T20:00:00.000Z'],
  ];
  assert.deepEqual(await requestedQuery(fetch, { targetDate: '2026-12-16' }), {
    url,
    filters: dateFilters,
    limit: undefined,
  });
  assert.deepEqual(await requestedQuery(fetchStore, { targetDate: '2026-12-16' }), {
    url,
    filters: [storeFilter, ...dateFilters],
    limit: undefined,
  });
});

test('登録済みの投稿Noを指定すると、その投稿日時より新しい投稿を件数の上限なしで取得する', async () => {
  const latestSavedNo = String(Date.parse('2026-12-17T20:10:50.363+09:00'));
  assert.deepEqual(await requestedQuery(fetchStore, { latestSavedNo }), {
    url,
    filters: [storeFilter, ['timestamp', 'GREATER_THAN', '2026-12-17T11:10:50.363Z']],
    limit: undefined,
  });
});

const visitDocument = (gender: string, name = '山田', timestampValue = '2026-12-17T11:10:50.363Z') => ({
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
  assert.deepEqual(parse(JSON.stringify([visitDocument('male')]), []), [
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
    ...['male', 'female', 'couple', 'group', 'unknown'].map(gender => visitDocument(gender)),
    visitDocument('staff', 'お店'),
    visitDocument('staff_announcement', 'お店からのお知らせ'),
    visitDocument('male', '常連の店長'),
  ]);
  assert.deepEqual(
    parse(json, ['店長']).map(({ authorType }) => authorType),
    ['MAN', 'WOMAN', 'CAPPLE', 'OTHER', 'OTHER'],
  );
});

test('対象外の投稿は項目の形が違っても失敗にせず、対象の投稿の項目の形が違う場合はエラーにする', () => {
  const withFields = (gender: string, fields: object) => {
    const { document } = visitDocument(gender);
    return JSON.stringify([{ document: { fields: { ...document.fields, ...fields } } }]);
  };
  assert.deepEqual(parse(withFields('staff', { name: null, comment: 1, timestamp: null }), []), []);
  assert.equal(parse(withFields('male', { gender: null }), [])[0].authorType, 'OTHER');
  assert.throws(() => parse(withFields('male', { comment: null }), []), /本文/);
});

test('該当する投稿がなければ空とし、形式や必須項目が不正ならエラーにする', () => {
  assert.deepEqual(parse('[{"readTime":"2026-12-17T14:42:33Z"}]', []), []);
  assert.deepEqual(parse('[{"document":null}]', []), []);
  for (const [json, error] of [
    ['{"error":{}}', /形式が不正/],
    // 投稿ではない値が混ざった場合は、黙って飛ばさずに知らせる。
    [JSON.stringify([visitDocument('male'), '不明']), /形式が不正です。（1）/],
    [JSON.stringify([visitDocument('male', ' ')]), /投稿者名/],
    [JSON.stringify([visitDocument('male', '山田', '不明')]), /番号が不正/],
    [JSON.stringify([{ document: { fields: { name: { stringValue: '山田' } } } }]), /本文/],
  ] as const) {
    assert.throws(() => parse(json, []), error);
  }
});
