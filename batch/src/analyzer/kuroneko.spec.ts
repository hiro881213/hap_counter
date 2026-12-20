import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AnalysisRange } from '../model/bbs-analytics.ts';
import { fetchKuroneko, parseKuroneko } from './kuroneko.ts';

interface StructuredQuery {
  from: unknown;
  orderBy: unknown;
  where?: {
    compositeFilter: {
      filters: { fieldFilter: { field: { fieldPath: string }; op: string; value: Record<string, string> } }[];
    };
  };
  limit?: number;
}

async function requestedQuery(range: AnalysisRange) {
  let url = '';
  let query: StructuredQuery | undefined;
  const pages = await fetchKuroneko(async (requested, json) => {
    url = requested;
    query = JSON.parse(json ?? '').structuredQuery;
    return '[]';
  }, range);
  assert.deepEqual(pages, ['[]']);
  assert.equal(
    url,
    'https://firestore.googleapis.com/v1/projects/nemovisit-8f90e/databases/(default)/documents:runQuery',
  );
  assert.ok(query);
  assert.deepEqual(query.from, [{ collectionId: 'visits' }]);
  assert.deepEqual(query.orderBy, [{ field: { fieldPath: 'timestamp' }, direction: 'DESCENDING' }]);
  const filters = query.where?.compositeFilter.filters.map(({ fieldFilter: { field, op, value } }) => [
    field.fieldPath,
    op,
    Object.values(value)[0],
  ]);
  return { filters, limit: query.limit };
}

test('取得日付を省略すると、絞り込まずに最新の投稿を取得する', async () => {
  assert.deepEqual(await requestedQuery({}), { filters: undefined, limit: 20 });
});

test('取得日付を指定すると、日本時間の5:00から翌日の5:00より前までの投稿を件数の上限なしで取得する', async () => {
  assert.deepEqual(await requestedQuery({ targetDate: '2026-12-19' }), {
    filters: [
      ['timestamp', 'GREATER_THAN_OR_EQUAL', '2026-12-18T20:00:00.000Z'],
      ['timestamp', 'LESS_THAN', '2026-12-19T20:00:00.000Z'],
    ],
    limit: undefined,
  });
});

test('登録済みの投稿Noを指定すると、その投稿日時より新しい投稿を件数の上限なしで取得する', async () => {
  const latestSavedNo = String(Date.parse('2026-12-20T03:21:13.329+09:00'));
  assert.deepEqual(await requestedQuery({ latestSavedNo }), {
    filters: [['timestamp', 'GREATER_THAN', '2026-12-19T18:21:13.329Z']],
    limit: undefined,
  });
});

const post = (
  gender: string,
  { name = 'なな', venue, timestampValue = '2026-12-19T18:21:13.329Z' }: Record<string, string | undefined> = {},
) => ({
  document: {
    fields: {
      name: { stringValue: name },
      gender: { stringValue: gender },
      comment: { stringValue: '今から\n伺います' },
      timestamp: { timestampValue },
      reply: { stringValue: 'なな様、ありがとうございます。' },
      ...(venue && { visitVenue: { stringValue: venue }, venue: { stringValue: venue } }),
    },
  },
});

test('投稿日時のミリ秒を投稿Noとし、タイトルは空、本文の改行は保持する', () => {
  assert.deepEqual(parseKuroneko(JSON.stringify([post('female', { venue: 'kuroneko' })]), []), [
    {
      internalNo: String(Date.parse('2026-12-19T18:21:13.329Z')),
      authorName: 'なな',
      authorType: 'WOMAN',
      postedAt: new Date('2026-12-20T03:21:13.329+09:00'),
      title: '',
      content: '今から\n伺います',
    },
  ]);
});

test('くろねこ・しろねこ（昼）・来店先のない投稿を対象とし、店舗のお知らせと除外投稿者を対象外とする', () => {
  const json = JSON.stringify([
    post('male', { name: 'くろ', venue: 'kuroneko' }),
    post('female', { name: 'しろ', venue: 'shironeko' }),
    post('couple', { name: '来店先なし' }),
    post('group', { name: 'グループ', venue: 'kuroneko' }),
    post('staff_announcement', { name: 'お店からのお知らせ' }),
    post('male', { name: 'スタッフ', venue: 'kuroneko' }),
  ]);
  assert.deepEqual(
    parseKuroneko(json, ['スタッフ']).map(({ authorName, authorType }) => [authorName, authorType]),
    [
      ['くろ', 'MAN'],
      ['しろ', 'WOMAN'],
      ['来店先なし', 'CAPPLE'],
      ['グループ', 'OTHER'],
    ],
  );
});

test('該当する投稿がなければ空とし、形式や必須項目が不正ならエラーにする', () => {
  assert.deepEqual(parseKuroneko('[{"readTime":"2026-12-20T03:00:00Z"}]', []), []);
  for (const [json, error] of [
    ['{"error":{}}', /形式が不正/],
    [JSON.stringify([post('male', { name: ' ' })]), /投稿者名/],
    [JSON.stringify([post('male', { timestampValue: '不明' })]), /番号が不正/],
  ] as const) {
    assert.throws(() => parseKuroneko(json, []), error);
  }
});
