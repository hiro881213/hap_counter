import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchHoneyTrap, parseHoneyTrap } from './honey-trap.ts';
import { fakeThreadBbs, threadBbsHtml } from './thread-bbs-testing.ts';

const url = new URL('https://www.bar-honeytrap.com/bbs/');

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
  const pages = [28, 27, 26, 25, 24].map(day => [{ no: day, name: '客', date: `2026/12/${day}(Mon) 12:00:00` }]);
  const { access, requested } = fakeThreadBbs(pages);
  const range = { targetDate: '2026-12-25' };
  const found = await fetchHoneyTrap(url, access, range, []);
  assert.deepEqual(
    found.flatMap(html => parseHoneyTrap(html, [], range).posts).map(({ internalNo }) => internalNo),
    ['25'],
  );
  assert.deepEqual(requested.slice(0, 2), [1, 4]);
});

test('除外投稿者名の設定がなくても、登録済みの投稿Noが店舗のスレッドにあるページでは止まらない', async () => {
  const date = '2026/12/28(Mon) 18:00:00';
  const { access, requested } = fakeThreadBbs([
    [{ no: 5, name: 'Honey Trap', title: '12月29日(火)', date }],
    [{ no: 20, name: '客', date }],
    [{ no: 9, name: '客', date }],
    [{ no: 8, name: '客', date }],
  ]);
  await fetchHoneyTrap(url, access, { latestSavedNo: '9' }, []);
  assert.deepEqual(requested, [1, 2, 3]);
});
