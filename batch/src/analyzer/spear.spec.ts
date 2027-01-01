import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSpear } from './spear.ts';
import { threadBbsHtml } from './thread-bbs-testing.ts';

// ページの探し方や投稿の変換は thread-bbs.spec.ts で確認する。
test('除外投稿者名の設定がなくても、店舗のスレッドをイベントとし、表記の違う店舗の返信も除く', () => {
  const date = '2027/01/01(Fri) 14:49:35';
  const html = threadBbsHtml([
    {
      no: 4842,
      name: 'BAR SPEAR',
      title: '１月２日(土)  ※前日書き込みスレッド',
      date,
      replies: [
        { no: 4849, name: '♀', sex: '(女性)', date },
        { no: 4852, name: 'SPEAR', date },
      ],
    },
    { no: 4373, name: 'BAR SPEAR', title: '１２月3０日(水)  昼:THE・昼MEN！  夜:パワーチャージ', date },
    // 日付のない店舗のお知らせは、イベントにも投稿にもしない。
    { no: 4829, name: 'BAR SPEAR', title: '2026年 ありがとうございました☆彡', date },
    { no: 4850, name: 'ヨコザワさん', sex: '(男性)', date, replies: [{ no: 4853, name: 'BAR SPEAR', date }] },
    // 店舗名をカタカナで書いた投稿者は、店舗とみなさない。
    { no: 4854, name: 'スピア好き', sex: '(カップル)', date },
    { no: 4855, name: '常連', date },
  ]);
  const { events, posts } = parseSpear(html, ['常連']);
  assert.deepEqual(events, [
    { internalNo: '4842', visitDate: '2027-01-02' },
    { internalNo: '4373', visitDate: '2026-12-30' },
  ]);
  assert.deepEqual(
    posts.map(({ internalNo, authorType, eventNo }) => [internalNo, authorType, eventNo]),
    [
      ['4849', 'WOMAN', '4842'],
      ['4850', 'MAN', null],
      ['4854', 'CAPPLE', null],
    ],
  );
});

test('取得日付は日本時間の5:00で区切る', () => {
  const html = threadBbsHtml([
    { no: 1, name: '客', date: '2027/01/02(Sat) 04:59:59' },
    { no: 2, name: '客', date: '2027/01/02(Sat) 05:00:00' },
  ]);
  const posts = (targetDate: string) => parseSpear(html, [], { targetDate }).posts.map(({ internalNo }) => internalNo);
  assert.deepEqual(posts('2027-01-01'), ['1']);
  assert.deepEqual(posts('2027-01-02'), ['2']);
});
