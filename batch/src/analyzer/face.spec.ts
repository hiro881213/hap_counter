import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchFace, parseFace } from './face.ts';
import { fakeThreadBbs, threadBbsHtml } from './thread-bbs-testing.ts';

const url = new URL('https://bar-face.jp/bbs/');

// ページの探し方や投稿の変換は thread-bbs.spec.ts で確認する。
test('除外投稿者名の設定がなくても、店舗のスレッドをイベントとし、店舗の返信を除く', () => {
  const date = '2026/12/29(Tue) 15:26:39';
  const html = threadBbsHtml([
    {
      no: 12146,
      name: 'BARフェイス',
      title: '《前日告知専用スレッド》 12月30日(水)昼の部: ★昼・レディースDay★夜の部:★レディースDay★',
      date,
      replies: [
        { no: 12147, name: 'Aki', sex: '(女性)', date },
        { no: 12148, name: 'BARフェイス', date },
      ],
    },
    { no: 12092, name: 'BARフェイス', title: '1月2日(土)昼の部: ★昼・新年会★', date },
    { no: 12139, name: 'yuz', sex: '(男性)', date, replies: [{ no: 12143, name: 'BARフェイス', date }] },
    // 店舗名の一部だけが同じ投稿者は、店舗とみなさない。
    { no: 12130, name: 'フェイス', sex: '(男性)', date },
    { no: 12120, name: '常連', date },
  ]);
  const { events, posts } = parseFace(html, ['常連']);
  assert.deepEqual(events, [
    { internalNo: '12146', visitDate: '2026-12-30' },
    { internalNo: '12092', visitDate: '2027-01-02' },
  ]);
  assert.deepEqual(
    posts.map(({ internalNo, eventNo }) => [internalNo, eventNo]),
    [
      ['12147', '12146'],
      ['12139', null],
      ['12130', null],
    ],
  );
});

test('1ページに数日分の投稿があっても、取得日付の投稿があるページを探す', async () => {
  // 日付は12月29日から2日ずつ古くなる。
  const pages = [29, 27, 25, 23, 21].map(day => [
    { no: day * 10, name: '客', date: `2026/12/${day}(Mon) 12:00:00` },
    { no: day * 10 - 9, name: '客', date: `2026/12/${day - 1}(Mon) 12:00:00` },
  ]);
  const { access } = fakeThreadBbs(pages);
  const range = { targetDate: '2026-12-24' };
  const found = await fetchFace(url, access, range, []);
  assert.deepEqual(
    found.flatMap(html => parseFace(html, [], range).posts).map(({ internalNo }) => internalNo),
    ['241'],
  );
});

test('除外投稿者名の設定がなくても、登録済みの投稿Noが店舗のスレッドにあるページでは止まらない', async () => {
  const date = '2026/12/29(Tue) 15:00:00';
  const { access, requested } = fakeThreadBbs([
    [{ no: 5, name: 'BARフェイス', title: '12月30日(水)', date }],
    [{ no: 20, name: '客', date }],
    [{ no: 9, name: '客', date }],
    [{ no: 8, name: '客', date }],
  ]);
  await fetchFace(url, access, { latestSavedNo: '9' }, []);
  assert.deepEqual(requested, [1, 2, 3]);
});
