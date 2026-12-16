import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchHideOutTen, parseHideOutTen } from './hide-out-ten.ts';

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

test('不正なレスポンスや必須項目の欠落はエラーにする', () => {
  assert.throws(() => parseHideOutTen('{', []), SyntaxError);
  assert.throws(() => parseHideOutTen('{}', []), /posts/);
  assert.throws(() => parse({ nickname: '　' }), /投稿者名/);
  assert.throws(() => parse({ title: null }), /タイトル/);
  assert.throws(() => parse({ message: undefined }), /本文/);
});

test('取得日付を省略すると最新のページだけを取得する', async () => {
  const { urls, fetchPage } = board(['2026-12-16', '2026-12-15']);
  assert.equal((await fetchPage())?.page, 1);
  assert.deepEqual(urls, ['https://example.org/bbs-api/posts?page=1']);
});

test('投稿のない日があっても、取得日付のページを見つける', async () => {
  const dates = ['2026-12-16', '2026-12-15', '2026-12-12', '2026-12-11', '2026-12-07', '2026-12-01', '2026-11-30'];
  for (const [index, date] of dates.entries()) {
    const { urls, fetchPage } = board(dates);
    assert.equal((await fetchPage(date))?.page, index + 1);
    assert.equal(new Set(urls).size, urls.length);
  }
  for (const date of ['2026-12-17', '2026-12-14', '2026-12-13', '2026-12-05', '2026-11-29', '2020-01-01']) {
    const { urls, fetchPage } = board(dates);
    assert.equal(await fetchPage(date), undefined);
    assert.equal(new Set(urls).size, urls.length);
  }
});

test('毎日投稿がある掲示板では、離れた日付も2回の取得で見つける', async () => {
  const dates = Array.from({ length: 60 }, (_, index) =>
    new Date(Date.UTC(2026, 11, 16 - index)).toISOString().slice(0, 10),
  );
  const { urls, fetchPage } = board(dates);
  assert.equal((await fetchPage(dates[40]))?.page, 41);
  assert.equal(urls.length, 2);
});

test('取得日付の検索中にページ情報が不正ならエラーにし、投稿がなければ対象なしとする', async () => {
  const url = new URL('https://example.org/bbs');
  for (const json of ['null', '{"posts":[]}', '{"totalPages":3}']) {
    await assert.rejects(
      fetchHideOutTen(url, async () => json, '2026-12-16'),
      /ページ情報/,
    );
  }
  assert.equal(await fetchHideOutTen(url, async () => '{"posts":[],"totalPages":1}', '2026-12-16'), undefined);
});

// 5:00区切りの1日分を1ページとする掲示板。翌日4:59の投稿も前日のページに含む。
function board(dates: string[]) {
  const urls: string[] = [];
  const access = async (url: string) => {
    urls.push(url);
    const page = Number(new URL(url).searchParams.get('page'));
    const start = Date.parse(`${dates[page - 1]}T05:00:00+09:00`);
    const posts = [start, start + 24 * 60 * 60 * 1000 - 60_000].map(time => ({
      createdAt: new Date(time).toISOString(),
    }));
    return JSON.stringify({ page, totalPages: dates.length, posts });
  };
  const fetchPage = async (targetDate?: string) => {
    const json = await fetchHideOutTen(new URL('https://example.org/bbs'), access, targetDate);
    return json && JSON.parse(json);
  };
  return { urls, fetchPage };
}
