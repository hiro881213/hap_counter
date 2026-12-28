import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayMs } from '../shared/business-date.ts';
import { fetchHideOutTen, fetchHideOutTenUntil, parseHideOutTen } from './hide-out-ten.ts';

const post = { nickname: '担当者', title: '題', message: '本文', number: 1 };
const parse = (fields: object) => parseHideOutTen(JSON.stringify({ posts: [{ ...post, ...fields }] }), [])[0];

test('gender だけで投稿者タイプを判定する', () => {
  for (const [gender, expected] of [
    ['男性', 'MAN'],
    ['女性', 'WOMAN'],
    ['カップル', 'CAPPLE'],
    ['不明', 'OTHER'],
    [undefined, 'OTHER'],
  ]) {
    assert.equal(parse({ gender, authorType: '女性' })?.authorType, expected);
  }
});

test('16桁の数値を丸めず、文字列の投稿番号も桁数と形式を検証する', () => {
  const json = '{"posts":[{"nickname":"担当者","title":"題","message":"本文","number":9999999999999999}]}';
  assert.equal(parseHideOutTen(json, [])[0]?.internalNo, '9999999999999999');
  assert.equal(parse({ number: '0' })?.internalNo, '0');
  for (const number of [-1, 1.5, null, 'No.123', '10000000000000000']) {
    assert.throws(() => parse({ number }), /掲示板内番号/);
  }
});

test('日時の時差とミリ秒を保持し、欠落・不明の場合は null にする', () => {
  assert.deepEqual(
    parse({ createdAt: '2026-12-14T07:00:00.437+09:00' })?.postedAt,
    new Date('2026-12-13T22:00:00.437Z'),
  );
  for (const createdAt of [undefined, null, '不明']) assert.equal(parse({ createdAt })?.postedAt, null);
});

test('空配列と全件除外では投稿を返さない', () => {
  assert.deepEqual(parseHideOutTen('{"posts":[]}', []), []);
  assert.deepEqual(parseHideOutTen(JSON.stringify({ posts: [post, { nickname: '副店長' }] }), ['担当', '店長']), []);
});

test('除外投稿者の投稿は、投稿者名以外の項目の形が違っても失敗にしない', () => {
  const json = JSON.stringify({
    posts: [{ nickname: '店長', title: null, message: 1, number: 'No.1', createdAt: {} }],
  });
  assert.deepEqual(parseHideOutTen(json, ['店長']), []);
});

test('不正なレスポンスや必須項目の欠落はエラーにする', () => {
  assert.throws(() => parseHideOutTen('{', []), SyntaxError);
  assert.throws(() => parseHideOutTen('{}', []), /posts/);
  assert.throws(() => parseHideOutTen('null', []), /posts/);
  assert.throws(() => parseHideOutTen('{"posts":[null]}', []), /posts が不正です。（posts\.0）/);
  assert.throws(() => parse({ nickname: '　' }), /投稿者名/);
  assert.throws(() => parse({ title: null }), /タイトル/);
  assert.throws(() => parse({ message: undefined }), /本文/);
});

test('取得日付を省略すると最新のページだけを取得する', async () => {
  const { urls, fetchPages } = board(['2026-12-16'], ['2026-12-16']);
  assert.deepEqual(await fetchPages(), [1]);
  assert.deepEqual(urls, ['https://example.org/bbs-api/posts?page=1']);
});

test('取得日付の投稿がなくなるまで次のページを取得する', async () => {
  const pages = [
    ['2026-12-16'],
    ['2026-12-16', '2026-12-15'],
    ['2026-12-15'],
    ['2026-12-15'],
    ['2026-12-15', '2026-12-12'],
    ['2026-12-11'],
    ['2026-12-07'],
    ['2026-12-07'],
  ];
  for (const [date, expected] of [
    ['2026-12-17', []],
    ['2026-12-16', [1, 2]],
    ['2026-12-15', [2, 3, 4, 5]],
    ['2026-12-14', []],
    ['2026-12-12', [5]],
    ['2026-12-11', [6]],
    ['2026-12-09', []],
    ['2026-12-07', [7, 8]],
    ['2020-01-01', []],
  ] as const) {
    const { urls, fetchPages } = board(...pages);
    assert.deepEqual(await fetchPages(date), expected, date);
    assert.equal(new Set(urls).size, urls.length);
    assert.ok(urls.every(url => Number(new URL(url).searchParams.get('page')) <= pages.length));
  }
});

test('毎日1ページの掲示板では、離れた日付も前後のページの確認だけで取得する', async () => {
  const pages = Array.from({ length: 60 }, (_, index) => [
    new Date(Date.UTC(2026, 11, 16 - index)).toISOString().slice(0, 10),
  ]);
  const { urls, fetchPages } = board(...pages);
  assert.deepEqual(await fetchPages(pages[40][0]), [41]);
  assert.deepEqual(
    urls.map(url => new URL(url).search),
    ['?page=1', '?page=41', '?page=40', '?page=42'],
  );
});

test('取得日付の検索中にページ情報が不正ならエラーにし、投稿がなければ対象なしとする', async () => {
  const url = new URL('https://example.org/bbs');
  for (const json of ['null', '{"posts":[]}', '{"totalPages":3}']) {
    await assert.rejects(
      fetchHideOutTen(url, async () => json, '2026-12-16'),
      /ページ情報/,
    );
  }
  assert.deepEqual(await fetchHideOutTen(url, async () => '{"posts":[],"totalPages":1}', '2026-12-16'), []);
});

test('登録済みの投稿Noに届くページまで取得し、先頭の固定投稿や欠番があっても取りこぼさない', async () => {
  // 各ページの先頭は、その日で最も古い番号の固定投稿。15 は掲示板から削除済み。
  const numbers = [[18, 20, 19], [13, 17, 16, 14], [], [10, 12, 11], [9]];
  for (const [savedNo, expected] of [
    ['25', [1]],
    ['20', [1]],
    ['18', [1]],
    ['17', [1, 2]],
    ['15', [1, 2]],
    ['12', [1, 2, 3, 4]],
    ['1', [1, 2, 3, 4, 5]],
  ] as const) {
    const pages = await fetchHideOutTenUntil(
      new URL('https://example.org/bbs'),
      async url => {
        const page = Number(new URL(url).searchParams.get('page'));
        return JSON.stringify({
          page,
          totalPages: numbers.length,
          posts: numbers[page - 1].map(number => ({ number })),
        });
      },
      savedNo,
    );
    assert.deepEqual(
      pages.map(json => JSON.parse(json).page),
      expected,
      savedNo,
    );
  }
});

test('登録済みの投稿Noは16桁でも丸めずに比較する', async () => {
  const numbers = ['9999999999999999', '9999999999999998'];
  const access = async (url: string) =>
    `{"totalPages":2,"posts":[{"number":${numbers[Number(new URL(url).searchParams.get('page')) - 1]}}]}`;
  for (const [savedNo, pageCount] of [
    ['9999999999999999', 1],
    ['9999999999999998', 2],
  ] as const) {
    const pages = await fetchHideOutTenUntil(new URL('https://example.org/bbs'), access, savedNo);
    assert.equal(pages.length, pageCount, savedNo);
  }
});

test('投稿Noまでの取得中にページ情報や投稿番号が不正ならエラーにする', async () => {
  const url = new URL('https://example.org/bbs');
  await assert.rejects(
    fetchHideOutTenUntil(url, async () => '{"posts":[]}', '1'),
    /ページ情報/,
  );
  await assert.rejects(
    fetchHideOutTenUntil(url, async () => '{"totalPages":1,"posts":[{"number":null}]}', '1'),
    /掲示板内番号/,
  );
});

// 各ページにある投稿の日付を指定する。5:00区切りのため、翌日4:59の投稿も前日に含む。
function board(...pages: string[][]) {
  const urls: string[] = [];
  const access = async (url: string) => {
    urls.push(url);
    const page = Number(new URL(url).searchParams.get('page'));
    const posts = pages[page - 1].flatMap(date => {
      const start = Date.parse(`${date}T05:00:00+09:00`);
      return [start + dayMs - 60_000, start].map(time => ({ createdAt: new Date(time).toISOString() }));
    });
    return JSON.stringify({ page, totalPages: pages.length, posts });
  };
  const fetchPages = async (targetDate?: string) => {
    const jsons = await fetchHideOutTen(new URL('https://example.org/bbs'), access, targetDate);
    return jsons.map(json => JSON.parse(json).page);
  };
  return { urls, fetchPages };
}
