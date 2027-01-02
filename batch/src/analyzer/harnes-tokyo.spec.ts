import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import { analyzeVisitors } from '../service/analyze-visitors.ts';
import { popupHtml } from './harnes-tokyo-testing.ts';
import { fetchHarnesTokyo, parseHarnesTokyo } from './harnes-tokyo.ts';

const bbsUrl = new URL('https://harnes.tokyo/event-calendar/');

const events = [
  [2247, '2027/1/3　'],
  [2243, '2027/1/2　朝活&#038;新春セール'],
  [2110, '2026/12/31　年越し木曜'],
  [2112, '2026/12/30　通常水曜'],
  [2122, '2026/12/22　桃女火曜'],
  [2130, '2026/12/2　朝活水曜'],
  [2000, '年末年始のお知らせ'],
] as const;

/** 取得したイベントの番号と、イベントの一覧の検索語を返す。 */
async function fetched(range: AnalysisRange, now?: string, listed: ReadonlyArray<readonly [number, string]> = events) {
  let search: string | null = null;
  const opened: string[] = [];
  const access: AccessBbs = async (href, body) => {
    const url = new URL(href);
    if (url.pathname === '/wp-json/wp/v2/event') {
      assert.equal(body, undefined);
      search = url.searchParams.get('search');
      const found = listed.filter(([, title]) => title.includes(search ?? ''));
      return JSON.stringify(found.map(([id, rendered]) => ({ id, title: { rendered } })));
    }
    assert.equal(href, 'https://harnes.tokyo/wp-admin/admin-ajax.php');
    assert.ok(body instanceof URLSearchParams);
    assert.equal(body.get('action'), 'jet_popup_get_content');
    assert.equal(body.get('data[popup_id]'), '334');
    const id = body.get('data[postId]')!;
    opened.push(id);
    return JSON.stringify({ type: 'success', content: { content: `event ${id}` } });
  };
  const pages = await fetchHarnesTokyo(bbsUrl, access, range, now ? new Date(now) : undefined);
  assert.deepEqual(
    pages,
    opened.map(id => `event ${id}`),
  );
  return { search, opened };
}

test('前日・今日・翌日のイベントを、日本時間の5:00区切りで開く', async () => {
  const opened = async (now: string) => (await fetched({}, now)).opened;
  // 1月1日は休業日で、イベントがない。
  assert.deepEqual(await opened('2027-01-01T04:59:59+09:00'), ['2112', '2110']);
  assert.deepEqual(await opened('2027-01-01T05:00:00+09:00'), ['2110', '2243']);
  assert.deepEqual(await opened('2027-01-02T12:00:00+09:00'), ['2243', '2247']);
  assert.deepEqual(await opened('2027-01-10T12:00:00+09:00'), []);
});

test('取得日付を指定した場合は、タイトルの日付で検索し、その日のイベントだけを開く', async () => {
  assert.deepEqual(await fetched({ targetDate: '2026-12-02' }), { search: '2026/12/2', opened: ['2130'] });
  assert.deepEqual(await fetched({ targetDate: '2027-01-01' }), { search: '2027/1/1', opened: [] });
});

test('イベントの一覧や内容を取得できない場合は失敗とする', async () => {
  await assert.rejects(fetched({}, undefined, []), /イベントが取得できません/);
  await assert.rejects(
    fetchHarnesTokyo(bbsUrl, async () => '{"code":"rest_no_route"}', {}),
    /イベントの一覧が不正です/,
  );
  const access: AccessBbs = async (_url, body) =>
    body ? '{"success":false,"data":{"type":"error"}}' : '[{"id":1,"title":{"rendered":"2026/12/2"}}]';
  await assert.rejects(
    fetchHarnesTokyo(bbsUrl, access, { targetDate: '2026-12-02' }),
    /イベントの内容が取得できません/,
  );
});

test('イベントの日付を来店日として、店舗のお知らせと除外投稿者を除いた来店予告を表示順に返す', () => {
  const html = popupHtml([
    { no: 27650, date: '2026.12.20 17:31', name: 'A &amp;S', body: '<p>昼に<br>\n伺います</p>\n<p>楽しみです</p>\n' },
    { no: 27651, title: '', name: 'はる(髭)', gender: '(男性)' },
    { no: 27652, name: 'k&amp;h', gender: '(カップル)' },
    { no: 27653, name: '', gender: '()', body: '' },
    { no: 27654, title: '昼スタッフ', name: '', gender: '()', body: '<p>今日は鹿シチューだよー。</p>' },
    { no: 27655, name: '宣伝の人' },
  ]);
  const { events, posts } = parseHarnesTokyo(html, ['宣伝']);
  assert.deepEqual(events, [{ internalNo: '2116', visitDate: '2026-12-28' }]);
  assert.deepEqual(posts[0], {
    internalNo: '27650',
    postedAt: new Date('2026-12-20T17:31:00+09:00'),
    authorName: 'A &S',
    authorType: 'WOMAN',
    title: '昼',
    content: '昼に\n伺います\n楽しみです',
    eventNo: '2116',
  });
  assert.deepEqual(
    posts
      .slice(1)
      .map(({ internalNo, authorName, authorType, title, content }) => [
        internalNo,
        authorName,
        authorType,
        title,
        content,
      ]),
    [
      ['27651', 'はる(髭)', 'MAN', '', '伺います'],
      ['27652', 'k&h', 'CAPPLE', '昼', '伺います'],
      // 本文が未入力の場合は、タイトルを本文とする。
      ['27653', '名無し', 'OTHER', '昼', '昼'],
    ],
  );
});

test('タイトルか投稿者名で店舗のお知らせを見分け、読めない投稿日時は null にする', () => {
  const { posts } = parseHarnesTokyo(
    popupHtml([
      { no: 1, title: 'スタッフさんに会いに', date: '2026.02.29 12:00' },
      { no: 2, name: ' ', title: '夜スタッフ' },
      { no: 3, name: '', title: '夜', date: '' },
      { no: 4, name: 'スタッフはな', title: 'お昼はカレー' },
      { no: 5, name: '元スタッフ', title: '夜', date: '' },
    ]),
    [],
  );
  assert.deepEqual(
    posts.map(({ internalNo, postedAt }) => [internalNo, postedAt]),
    [
      ['1', null],
      ['3', null],
      ['5', null],
    ],
  );
});

test('タイトルだけの投稿も、イベントの日付の来店として人数を数える', async () => {
  const { events, posts } = parseHarnesTokyo(
    popupHtml([
      { no: 1, title: '初めて夜伺います', gender: '(男性)', body: '' },
      { no: 2, title: '行けなくなりました', body: '' },
      { no: 3, title: '', body: '' },
    ]),
    [],
  );
  const { male, counted, review } = await analyzeVisitors({
    dryRun: true,
    findPosts: async () =>
      posts.map(post => ({
        ...post,
        id: post.internalNo,
        storeId: 'store',
        createdAt: new Date(),
        eventDate: events[0].visitDate,
      })),
  });
  assert.deepEqual([male, counted], [1, 1]);
  assert.deepEqual(
    review.map(({ internalNo, reason }) => [internalNo, reason]),
    [
      ['2', '取消・不参加の可能性'],
      ['3', '来店の記載なし'],
    ],
  );
});

test('投稿がないイベントは、投稿なしとして返す', () => {
  assert.deepEqual(parseHarnesTokyo(popupHtml([], { date: '2027年1月3日(日)' }), []), {
    events: [{ internalNo: '2116', visitDate: '2027-01-03' }],
    posts: [],
  });
});

test('日付や投稿の項目を読めない場合は失敗とする', () => {
  assert.throws(() => parseHarnesTokyo(popupHtml([], { date: '準備中' }), []), /イベントの日付が取得できません/);
  assert.throws(() => parseHarnesTokyo('<p>準備中</p>', []), /項目が取得できません/);
  const html = popupHtml([{ no: 1 }]).replaceAll('elementor-element-6e03b9e', '');
  assert.throws(() => parseHarnesTokyo(html, []), /項目が取得できません/);
});
