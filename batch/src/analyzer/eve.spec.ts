import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AnalysisRange } from '../model/bbs-analytics.ts';
import { evePostsUrl, fetchEve, parseEve } from './eve.ts';

const bbsUrl = new URL('https://bar-eve-bbs.netlify.app/');

const post = (nickname: string, gender = '男性', createdAt = '2026-12-20T10:59:18.000Z', isAdmin = false) => ({
  id: `id-${nickname}`,
  nickname,
  gender,
  comment: '初見です。\n初めて行きます',
  createdAt,
  isAdmin,
  source: 'local',
  replies: [],
});
const response = (posts: unknown[], reqDateKey = '2026-12-20', businessResetTime = '04:00') =>
  JSON.stringify({ posts, settings: { businessResetTime }, currentBusinessDate: '2026-12-20', reqDateKey });

/** 取得した営業日（dateKey）を順に返す。 */
async function requestedDates(range: AnalysisRange, latest = response([])) {
  const dateKeys: (string | null)[] = [];
  const pages = await fetchEve(
    bbsUrl,
    async (url, json) => {
      assert.equal(json, undefined);
      const requested = new URL(url);
      assert.equal(
        requested.origin + requested.pathname,
        'https://bar-eve-bbs.netlify.app/.netlify/functions/getPosts',
      );
      const dateKey = requested.searchParams.get('dateKey');
      dateKeys.push(dateKey);
      return dateKey === 'today' ? latest : response([], dateKey ?? '');
    },
    range,
  );
  return { dateKeys, pages };
}

test('掲示板URLと同じサイトの API の URL を返す', () => {
  assert.equal(
    evePostsUrl(new URL('https://bar-eve-bbs.netlify.app/index.html?x=1'), '2026-12-19'),
    'https://bar-eve-bbs.netlify.app/.netlify/functions/getPosts?dateKey=2026-12-19',
  );
});

test('範囲の指定がない場合は今日の営業日だけを取得する', async () => {
  const latest = response([post('むー')]);
  assert.deepEqual(await requestedDates({}, latest), { dateKeys: ['today'], pages: [latest] });
});

test('取得日付を指定すると、4:00に切り替わる掲示板の営業日のその日と翌日を取得する', async () => {
  const { dateKeys, pages } = await requestedDates({ targetDate: '2026-12-18' });
  assert.deepEqual(dateKeys, ['today', '2026-12-18', '2026-12-19']);
  assert.deepEqual(
    pages.map(page => JSON.parse(page).reqDateKey),
    ['2026-12-18', '2026-12-19'],
  );
});

test('今日より後の営業日は取得せず、今日の営業日は最初に取得したものを使う', async () => {
  const latest = response([post('むー')]);
  assert.deepEqual(await requestedDates({ targetDate: '2026-12-19' }, latest), {
    dateKeys: ['today', '2026-12-19'],
    pages: [response([], '2026-12-19'), latest],
  });
  assert.deepEqual(await requestedDates({ targetDate: '2026-12-20' }, latest), {
    dateKeys: ['today'],
    pages: [latest],
  });
  assert.deepEqual(await requestedDates({ targetDate: '2026-12-21' }, latest), { dateKeys: ['today'], pages: [] });
});

test('登録済みの投稿Noを指定すると、その投稿の日付から今日までの営業日を取得する', async () => {
  // 2026-12-18 4:30（日本時間）は、5:00区切りでは 12/17、掲示板の営業日では 12/18 になる。
  const latestSavedNo = String(Date.parse('2026-12-18T04:30:00+09:00'));
  const { dateKeys } = await requestedDates({ latestSavedNo });
  assert.deepEqual(dateKeys, ['today', '2026-12-17', '2026-12-18', '2026-12-19']);
});

test('掲示板の営業日の切り替えが5:00より遅い場合はエラーにする', async () => {
  await assert.rejects(requestedDates({ targetDate: '2026-12-18' }, response([], '2026-12-20', '06:00')), /06:00/);
  assert.deepEqual((await requestedDates({}, response([], '2026-12-20', '05:00'))).dateKeys, ['today']);
});

test('掲示板の営業日の切り替え時刻が読めない場合は、既定の時刻とみなして取得する', async () => {
  for (const settings of [undefined, null, {}, { businessResetTime: 400 }]) {
    const latest = JSON.stringify({ ...JSON.parse(response([])), settings });
    assert.deepEqual((await requestedDates({ targetDate: '2026-12-18' }, latest)).dateKeys, [
      'today',
      '2026-12-18',
      '2026-12-19',
    ]);
  }
});

test('投稿日時のミリ秒を投稿Noとし、タイトルは空、本文の改行は保持する', () => {
  assert.deepEqual(parseEve(response([post('たっぴー', '男性', '2026-12-20T10:51:16.000Z')]), []), [
    {
      internalNo: String(Date.parse('2026-12-20T10:51:16.000Z')),
      authorName: 'たっぴー',
      authorType: 'MAN',
      postedAt: new Date('2026-12-20T19:51:16+09:00'),
      title: '',
      content: '初見です。\n初めて行きます',
    },
  ]);
});

test('同じ時刻の投稿は id の昇順に投稿Noを1ずつずらし、すべて別の投稿として返す', () => {
  const second = Date.parse('2026-12-20T10:59:18.000Z');
  const json = response([
    post('ひなこ', '女性', '2026-12-20T10:59:18.000Z'),
    post('たっぴー', '男性', '2026-12-20T10:59:18.000Z'),
    // ずらした番号と重なる、ミリ秒の入った投稿も、さらに後ろにずらす。
    post('ミリ秒', '男性', '2026-12-20T10:59:18.001Z'),
    post('次', '男性', '2026-12-20T10:59:18.005Z'),
  ]);
  assert.deepEqual(
    parseEve(json, []).map(({ authorName, internalNo, postedAt }) => [authorName, internalNo, postedAt?.toISOString()]),
    [
      // id-たっぴー < id-ひなこ（UTF-16 の順）なので、たっぴーが先になる。
      ['ひなこ', String(second + 1), '2026-12-20T10:59:18.000Z'],
      ['たっぴー', String(second), '2026-12-20T10:59:18.000Z'],
      ['ミリ秒', String(second + 2), '2026-12-20T10:59:18.001Z'],
      ['次', String(second + 5), '2026-12-20T10:59:18.005Z'],
    ],
  );
});

test('取得し直しても、並び順や除外投稿者・管理人の投稿にかかわらず投稿Noは変わらない', () => {
  const posts = [
    post('ひなこ', '女性', '2026-12-20T10:59:18.000Z'),
    post('たっぴー', '男性', '2026-12-20T10:59:18.000Z'),
    post('管理人', '管理人', '2026-12-20T10:59:18.000Z', true),
  ];
  const nos = (json: string, excluded: string[] = []) =>
    Object.fromEntries(parseEve(json, excluded).map(({ authorName, internalNo }) => [authorName, internalNo]));
  const first = nos(response(posts));
  assert.deepEqual(nos(response(posts.toReversed())), first);
  assert.deepEqual(nos(response(posts), ['ひなこ']), { たっぴー: first['たっぴー'] });
});

test('投稿者タイプを変換し、管理人の投稿と除外投稿者を対象外とする', () => {
  const json = response([
    ...['男性', '女性', 'カップル', '無記名'].map(gender => post(gender, gender)),
    post('大阪\u3000RED DRAGON', '管理人', '2026-12-20T01:40:35.000Z', true),
    post('スタッフ'),
  ]);
  assert.deepEqual(
    parseEve(json, ['スタッフ']).map(({ authorName, authorType }) => [authorName, authorType]),
    [
      ['男性', 'MAN'],
      ['女性', 'WOMAN'],
      ['カップル', 'CAPPLE'],
      ['無記名', 'OTHER'],
    ],
  );
});

test('ほかの掲示板からの転載を対象外とし、直接書かれた投稿の投稿Noは転載の有無で変えない', () => {
  const second = Date.parse('2026-12-20T10:59:18.000Z');
  const json = response([
    { ...post('1転載'), source: 'Romantic BBS' },
    post('2直接'),
    { ...post('3別の転載'), source: 'Other BBS' },
    { ...post('投稿元なし', '男性', '2026-12-20T11:00:00.000Z'), source: undefined },
  ]);
  assert.deepEqual(
    parseEve(json, []).map(({ authorName, internalNo }) => [authorName, internalNo]),
    [
      // 同じ時刻の転載（id-1転載）の後ろにずらした番号のままにする。
      ['2直接', String(second + 1)],
      ['投稿元なし', String(Date.parse('2026-12-20T11:00:00.000Z'))],
    ],
  );
});

test('取得日付を指定すると、日本時間の5:00から翌日の5:00より前までの投稿だけを返す', () => {
  const json = response([
    post('翌日5:00', '男性', '2026-12-17T20:00:00.000Z'),
    post('翌日4:59:59', '男性', '2026-12-17T19:59:59.999Z'),
    post('当日5:00', '男性', '2026-12-16T20:00:00.000Z'),
    post('当日4:59:59', '男性', '2026-12-16T19:59:59.999Z'),
  ]);
  assert.deepEqual(
    parseEve(json, [], { targetDate: '2026-12-17' }).map(({ authorName }) => authorName),
    ['翌日4:59:59', '当日5:00'],
  );
});

test('登録済みの投稿Noを指定すると、それより新しい投稿だけを返す', () => {
  const latestSavedNo = String(Date.parse('2026-12-19T03:57:13.000Z'));
  const json = response([
    post('新しい', '男性', '2026-12-19T04:07:34.000Z'),
    post('登録済み', '男性', '2026-12-19T03:57:13.000Z'),
    post('古い', '男性', '2026-12-19T03:00:00.000Z'),
  ]);
  assert.deepEqual(
    parseEve(json, [], { latestSavedNo }).map(({ authorName }) => authorName),
    ['新しい'],
  );
});

test('形式や必須項目が不正ならエラーにする', () => {
  assert.deepEqual(parseEve(response([]), []), []);
  for (const [json, error] of [
    ['{"error":"failed"}', /形式が不正/],
    ['{"posts":[]}', /形式が不正/],
    [response([null]), /形式が不正です。（posts\.0）/],
    [response([post(' ')]), /投稿者名/],
    [response([post('山田', '男性', '不明')]), /番号が不正/],
    [response([{ ...post('山田'), comment: undefined }]), /本文/],
    [response([{ ...post('山田'), id: undefined }]), /投稿ID/],
    [response([{ ...post('山田'), id: '' }]), /投稿ID/],
  ] as const) {
    assert.throws(() => parseEve(json, []), error);
  }
});
