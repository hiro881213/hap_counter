import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eszLimit, fetchEsz, parseEsz } from './esz.ts';

const post = (gender: string, name = '山田', timestamp = '2026-12-19T04:37:13.064Z') => ({
  id: 'Ubcc4mB5UVazWXsVEHQv',
  store: 'esz_osaka',
  name,
  gender,
  comment: '今から\n行きます',
  text: '今から\n行きます',
  reply: null,
  images: [],
  timestamp,
  createdAt: timestamp,
});
const page = (data: unknown[]) => JSON.stringify({ success: true, store: 'esz_osaka', count: data.length, data });

test('店舗URLにかかわらず、ESZの投稿を返す API から最新100件を取得する', async () => {
  const urls: string[] = [];
  const pages = await fetchEsz(async (url, json) => {
    assert.equal(json, undefined);
    urls.push(url);
    return '{}';
  });
  assert.deepEqual(pages, ['{}']);
  assert.deepEqual(urls, ['https://asia-northeast1-visit-announcement.cloudfunctions.net/getEszOsakaVisits?limit=100']);
});

test('投稿日時のミリ秒を投稿Noとし、タイトルは空、本文の改行は保持する', () => {
  assert.deepEqual(parseEsz(page([post('male')]), []), [
    {
      internalNo: String(Date.parse('2026-12-19T04:37:13.064Z')),
      authorName: '山田',
      authorType: 'MAN',
      postedAt: new Date('2026-12-19T13:37:13.064+09:00'),
      title: '',
      content: '今から\n行きます',
    },
  ]);
});

test('投稿者タイプを変換し、店舗のお知らせと除外投稿者を対象外とする', () => {
  const json = page([
    ...['male', 'female', 'couple', 'group', 'unknown'].map(gender => post(gender)),
    post('staff', 'お店'),
    post('male', '常連の店長'),
  ]);
  assert.deepEqual(
    parseEsz(json, ['店長']).map(({ authorType }) => authorType),
    ['MAN', 'WOMAN', 'CAPPLE', 'OTHER', 'OTHER'],
  );
});

test('取得日付を指定すると、日本時間の5:00から翌日の5:00より前までの投稿だけを返す', () => {
  const json = page([
    post('male', '翌日5:00', '2026-12-17T20:00:00.000Z'),
    post('male', '翌日4:59:59', '2026-12-17T19:59:59.999Z'),
    post('male', '当日5:00', '2026-12-16T20:00:00.000Z'),
    post('male', '当日4:59:59', '2026-12-16T19:59:59.999Z'),
  ]);
  assert.deepEqual(
    parseEsz(json, [], { targetDate: '2026-12-17' }).map(({ authorName }) => authorName),
    ['翌日4:59:59', '当日5:00'],
  );
});

test('登録済みの投稿Noを指定すると、それより新しい投稿だけを返す', () => {
  const latestSavedNo = String(Date.parse('2026-12-19T03:57:13.438Z'));
  const json = page([
    post('male', '新しい', '2026-12-19T04:07:34.533Z'),
    post('male', '登録済み', '2026-12-19T03:57:13.438Z'),
    post('male', '古い', '2026-12-19T03:00:00.000Z'),
  ]);
  assert.deepEqual(
    parseEsz(json, [], { latestSavedNo }).map(({ authorName }) => authorName),
    ['新しい'],
  );
});

test('最新100件にその日の投稿がすべて含まれるとは限らない場合はエラーにする', () => {
  const full = (oldest: string) =>
    page([...Array.from({ length: eszLimit - 1 }, () => post('male')), post('male', '最古', oldest)]);
  // 最も古い投稿がその日より前なら、その日の投稿はすべて含まれている。
  assert.equal(parseEsz(full('2026-12-18T19:59:59.999Z'), [], { targetDate: '2026-12-19' }).length, eszLimit - 1);
  for (const oldest of ['2026-12-18T20:00:00.000Z', '2026-12-20T00:00:00.000Z']) {
    assert.throws(() => parseEsz(full(oldest), [], { targetDate: '2026-12-19' }), /最新100件/);
  }
  // 店舗のお知らせや除外投稿者の投稿も、取得できた範囲の判定に含める。
  const withNotice = page([
    ...Array.from({ length: eszLimit - 1 }, () => post('male')),
    post('staff', 'ESZ', '2026-12-18T00:00:00.000Z'),
  ]);
  assert.equal(parseEsz(withNotice, [], { targetDate: '2026-12-19' }).length, eszLimit - 1);
  // 100件に満たなければ、掲示板の全投稿を取得できている。
  assert.deepEqual(parseEsz(page([post('male')]), [], { targetDate: '2026-12-18' }), []);
});

test('店舗のお知らせと除外投稿者の投稿は、項目の形が違っても失敗にしない', () => {
  const json = page([
    { gender: 'staff', name: null, timestamp: 1 },
    { ...post('male', '店長'), comment: null, timestamp: null },
  ]);
  assert.deepEqual(parseEsz(json, ['店長']), []);
});

test('形式や必須項目が不正ならエラーにする', () => {
  assert.deepEqual(parseEsz(page([]), []), []);
  for (const [json, error] of [
    ['{"success":false,"error":"failed"}', /形式が不正/],
    ['{"success":true}', /形式が不正/],
    ['{"success":true,"data":[null]}', /形式が不正です。（data\.0）/],
    [page([post('male', ' ')]), /投稿者名/],
    [page([post('male', '山田', '不明')]), /番号が不正/],
    [page([{ ...post('male'), comment: undefined }]), /本文/],
  ] as const) {
    assert.throws(() => parseEsz(json, []), error);
  }
});
