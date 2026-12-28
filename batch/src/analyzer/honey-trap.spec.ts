import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchHoneyTrap, parseHoneyTrap } from './honey-trap.ts';
import { threadBbsHtml, type FakeThread } from './thread-bbs-testing.ts';

// ページの探し方や投稿の変換は thread-bbs.spec.ts で確認する。
test('除外投稿者名の設定がなくても、店舗のスレッドをイベントとし、店舗の返信を除く', () => {
  const date = '2026/12/28(Mon) 18:00:00';
  const html = threadBbsHtml([
    {
      no: 72415,
      name: 'Honey Trap',
      title: '12月29日(火)昼の部；10’00オープン！昼顔＆レディースday☆夜の部；スケベニット★前日予告専用スレッド',
      date,
      replies: [
        { no: 72420, name: 'みず', sex: '(女性)', date },
        { no: 72421, name: ' HoneyTrap', date },
      ],
    },
    { no: 72410, name: 'HoneyTrap', title: '1月2日(土)昼の部；新年会', date },
    { no: 72400, name: 'マイケル', sex: '(男性)', date, replies: [{ no: 72401, name: ' Honey Trap', date }] },
    { no: 72390, name: '常連', date },
  ]);
  const { events, posts } = parseHoneyTrap(html, ['常連']);
  assert.deepEqual(events, [
    { internalNo: '72415', visitDate: '2026-12-29' },
    { internalNo: '72410', visitDate: '2027-01-02' },
  ]);
  assert.deepEqual(
    posts.map(({ internalNo, eventNo }) => [internalNo, eventNo]),
    [
      ['72420', '72415'],
      ['72400', null],
    ],
  );
});

test('取得日付のページは1日1ページの見当で探す', async () => {
  const requested: string[] = [];
  const page = (no: number): FakeThread[] => [{ no: 100 - no, name: '客', date: `2026/12/${29 - no}(Mon) 12:00:00` }];
  const access = async (href: string) => {
    requested.push(href);
    return threadBbsHtml(page(Number(new URL(href).searchParams.get('page') ?? 0) / 10 + 1));
  };
  const range = { targetDate: '2026-12-25' };
  const pages = await fetchHoneyTrap(new URL('https://www.bar-honeytrap.com/bbs/'), access, range, []);
  assert.deepEqual(
    pages.flatMap(html => parseHoneyTrap(html, [], range).posts).map(({ internalNo }) => internalNo),
    ['96'],
  );
  assert.deepEqual(requested.slice(0, 2), [
    'https://www.bar-honeytrap.com/bbs/',
    'https://www.bar-honeytrap.com/bbs/index.php?page=30',
  ]);
});

test('登録済みの投稿Noが店舗のスレッドにあっても止まらない', async () => {
  const date = '2026/12/28(Mon) 18:00:00';
  const pages = [
    [{ no: 5, name: 'Honey Trap', title: '12月29日(火)', date }],
    [{ no: 20, name: '客', date }],
    [{ no: 9, name: '客', date }],
    [{ no: 8, name: '客', date }],
  ].map(threadBbsHtml);
  const access = async (href: string) => pages[Number(new URL(href).searchParams.get('page') ?? 0) / 10];
  const url = new URL('https://www.bar-honeytrap.com/bbs/');
  assert.equal((await fetchHoneyTrap(url, access, { latestSavedNo: '9' }, [])).length, 3);
});
