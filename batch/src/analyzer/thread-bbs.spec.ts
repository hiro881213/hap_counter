import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AnalysisRange } from '../model/bbs-analytics.ts';
import { fakeThreadBbs, threadBbsHtml, type FakeThread } from './thread-bbs-testing.ts';
import { createThreadBbs, parseEventDate, threadPageUrl } from './thread-bbs.ts';

const url = new URL('https://example.org/bbs/');
const staff = ['BAR RUSK'];
const bbs = createThreadBbs({ pagesPerDay: 2 });
const event = (no: number, title: string, date: string, replies: FakeThread['replies'] = []): FakeThread => ({
  no,
  name: 'BAR RUSK',
  title,
  date,
  replies,
});
const visitor = (no: number, date = '2026/12/28(Mon) 12:00:00', replies: FakeThread['replies'] = []): FakeThread => ({
  no,
  name: `客${no}`,
  sex: '(男性)',
  date,
  replies,
});

test('イベントへの返信に来店日を付け、通常の投稿は返信を除いて返す', () => {
  const html = threadBbsHtml([
    event(1, '《イベント前日予告専用》12月29日(火)BAR RUSKの営業◆昼&amp;夜', '2026/12/28(Mon) 11:50:03', [
      { no: 5, name: ' 花子 ', sex: '(女性)', date: '2026/12/29(Tue) 04:59:59', content: '昼に<br>行きます' },
      { no: 6, name: 'BAR RUSK', date: '2026/12/28(Mon) 13:00:00' },
      { no: 7, name: '二人', sex: '(カップル)', date: '2026/12/28(Mon) 14:00:00' },
    ]),
    event(2, '12月24日(木)BAR RUSKの営業', '2026/12/24(Thu) 05:02:20'),
    event(3, '年末のお知らせ', '2026/12/28(Mon) 10:00:00', [
      { no: 8, name: '無選択', date: '2026/12/28(Mon) 15:00:00' },
    ]),
    visitor(4, '2026/12/28(Mon) 07:25:58', [
      { no: 9, name: 'BAR RUSK', date: '2026/12/28(Mon) 08:00:00' },
      { no: 10, name: '客4', sex: '(男性)', date: '2026/12/28(Mon) 17:00:00' },
    ]),
  ]);
  const { events, posts } = bbs.parse(html, staff);
  assert.deepEqual(events, [
    { internalNo: '1', visitDate: '2026-12-29' },
    { internalNo: '2', visitDate: '2026-12-24' },
  ]);
  assert.deepEqual(posts[0], {
    internalNo: '5',
    authorName: '花子',
    authorType: 'WOMAN',
    postedAt: new Date('2026-12-29T04:59:59+09:00'),
    title: 'Re: 《イベント前日予告専用》12月29日(火)BAR RUSKの営業◆昼&夜',
    content: '昼に\n行きます',
    eventNo: '1',
  });
  assert.deepEqual(
    posts.map(({ internalNo, authorType, eventNo }) => [internalNo, authorType, eventNo]),
    [
      ['5', 'WOMAN', '1'],
      ['7', 'CAPPLE', '1'],
      ['8', 'OTHER', null],
      ['4', 'MAN', null],
    ],
  );
  assert.throws(() => bbs.parse(' ', staff), /HTMLが空/);
});

test('取得日付は5:00区切りの投稿日で絞り込み、該当する投稿のないイベントは返さない', () => {
  const html = threadBbsHtml([
    event(1, '12月29日(火)の営業', '2026/12/28(Mon) 11:50:03', [
      { no: 5, name: 'A', date: '2026/12/29(Tue) 04:59:59' },
      { no: 6, name: 'B', date: '2026/12/29(Tue) 05:00:00' },
    ]),
    event(2, '12月28日(月)の営業', '2026/12/27(Sun) 11:50:03'),
    visitor(3, '2026/12/29(Tue) 05:00:00'),
  ]);
  const parse = (range: AnalysisRange) => {
    const { events, posts } = bbs.parse(html, staff, range);
    return [events.map(event => event.visitDate), posts.map(post => post.internalNo)];
  };
  assert.deepEqual(parse({ targetDate: '2026-12-28' }), [['2026-12-29'], ['5']]);
  assert.deepEqual(parse({ targetDate: '2026-12-29' }), [['2026-12-29'], ['6', '3']]);
  assert.deepEqual(parse({ targetDate: '2026-12-30' }), [[], []]);
  // 投稿Noでは絞り込まない。
  assert.deepEqual(parse({ latestSavedNo: '99' }), [
    ['2026-12-29', '2026-12-28'],
    ['5', '6', '3'],
  ]);
});

test('イベントのタイトルの最初の日付を、投稿日時に最も近い年の開始日とする', () => {
  const posted = new Date('2026-12-28T12:00:00+09:00');
  for (const [title, expected] of [
    ['12月28日(月)BAR RUSKの営業', '2026-12-28'],
    ['｟イベント前日予告専用｠１月２日(土)の営業', '2027-01-02'],
    ['12月31日〜1月3日 年越し', '2026-12-31'],
    ['1/2(土)の営業', '2027-01-02'],
    ['2027/1/2の営業', '2027-01-02'],
    ['13月1日', null],
    ['2月30日', null],
    ['13周年ありがとうございます', null],
  ] as const) {
    assert.equal(parseEventDate(title, posted), expected, title);
  }
  assert.equal(parseEventDate('12月31日(木)の営業', new Date('2027-01-01T01:00:00+09:00')), '2026-12-31');
  assert.equal(parseEventDate('12月31日(木)の営業', null), null);
});

function fakeBbs(pages: FakeThread[][]) {
  const { access, requested } = fakeThreadBbs(pages);
  return { requested, fetch: (range: AnalysisRange) => bbs.fetch(url, access, range, staff) };
}

test('店舗の投稿者名を指定した掲示板では、除外投稿者のスレッドをイベントとせず、投稿も返信も返さない', () => {
  const date = '2026/12/28(Mon) 12:00:00';
  const html = threadBbsHtml([
    event(1, '12月29日(火)の営業', date, [
      { no: 5, name: '花子', date },
      { no: 6, name: '迷惑', date },
    ]),
    { no: 2, name: '迷惑', title: '12月30日(水)に行きます', date, replies: [{ no: 7, name: '太郎', date }] },
  ]);
  const { events, posts } = createThreadBbs({ pagesPerDay: 1, staffNames: staff }).parse(html, ['迷惑']);
  assert.deepEqual(events, [{ internalNo: '1', visitDate: '2026-12-29' }]);
  assert.deepEqual(
    posts.map(({ internalNo, eventNo }) => [internalNo, eventNo]),
    [['5', '1']],
  );
});

test('最新のページは掲示板URLのまま、古いページは表示を始める位置を指定する', () => {
  assert.equal(threadPageUrl(url, 1), url.href);
  assert.equal(threadPageUrl(url, 3), 'https://example.org/bbs/index.php?page=20');
});

test('登録済みの投稿Noがイベントのスレッドや返信にあっても止まらず、通常の投稿がすべて登録済みになるまで遡る', async () => {
  const old = '2026/12/27(Sun) 12:00:00';
  const { requested, fetch } = fakeBbs([
    // 固定されたイベントとその返信は、登録済みの番号でも止まらない。
    [event(50, '12月28日(月)の営業', old, [{ no: 60, name: 'A', date: old }]), visitor(75)],
    // イベントだけのページでも止まらない。
    [event(40, '12月27日(日)の営業', old)],
    // 古い番号のまま表示される投稿が1件あっても止まらない。返信の番号が新しければ新しい投稿とみなす。
    [visitor(5), visitor(45, old, [{ no: 72, name: 'BAR RUSK', date: old }])],
    [visitor(70), visitor(69)],
    [visitor(68)],
  ]);
  assert.equal((await fetch({ latestSavedNo: '70' })).length, 4);
  assert.deepEqual(requested, [1, 2, 3, 4]);
});

test('店舗の投稿者名を指定した掲示板では、除外投稿者名の設定がなくても、店舗のスレッドにある登録済みの番号で止まらない', async () => {
  const date = '2026/12/28(Mon) 12:00:00';
  const { access, requested } = fakeThreadBbs([
    [event(5, '12月29日(火)の営業', date)],
    [visitor(20)],
    [visitor(9)],
    [visitor(8)],
  ]);
  const { fetch } = createThreadBbs({ pagesPerDay: 1, staffNames: staff });
  await fetch(url, access, { latestSavedNo: '9' }, []);
  assert.deepEqual(requested, [1, 2, 3]);
});

test('掲示板の最後まで登録済みの投稿が現れなければ、投稿のないページで止まる', async () => {
  const { requested, fetch } = fakeBbs([[visitor(75)], [visitor(74)]]);
  await fetch({ latestSavedNo: '1' });
  assert.deepEqual(requested, [1, 2, 3]);
});

test('範囲の指定がなければ最新のページだけを、取得日付ではその日の投稿か返信があるページだけを返す', async () => {
  const day = (date: number) => `2026/12/${date}(Mon) 12:00:00`;
  const pages = [
    [visitor(90, day(28))],
    // 27日の投稿に28日の返信が付き、28日のページに表示される。
    [visitor(80, day(28)), visitor(70, day(27), [{ no: 85, name: 'BAR RUSK', date: day(28) }])],
    [event(60, '12月27日(日)の営業', day(26), [{ no: 65, name: 'A', date: day(27) }])],
    [visitor(50, day(26))],
    [visitor(40, day(25))],
  ];
  const numbers = async (range: AnalysisRange) =>
    (await fakeBbs(pages).fetch(range)).map(html => pages.findIndex(page => threadBbsHtml(page) === html) + 1);
  assert.deepEqual(await numbers({}), [1]);
  assert.deepEqual(await numbers({ targetDate: '2026-12-27' }), [2, 3]);
  assert.deepEqual(await numbers({ targetDate: '2026-12-26' }), [3, 4]);
  assert.deepEqual(await numbers({ targetDate: '2026-12-29' }), []);
});
