import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchSpear, parseSpear } from './spear.ts';
import { fakeThreadBbs, threadBbsHtml } from './thread-bbs-testing.ts';

const url = new URL('https://www.barspear.com/bbs/');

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

test('1ページに1週間分の投稿があり、見当のページが掲示板の最後を超えても、取得日付の投稿があるページを探す', async () => {
  // 1ページ目は12月31日と25日、2ページ目は24日と18日、3ページ目は17日と11日の投稿。
  const pages = [31, 24, 17].map(day => [
    { no: day * 10, name: '客', date: `2026/12/${day}(Thu) 12:00:00` },
    { no: day * 10 - 60, name: '客', date: `2026/12/${day - 6}(Fri) 12:00:00` },
  ]);
  const { access, requested } = fakeThreadBbs(pages);
  const range = { targetDate: '2026-12-18' };
  const found = await fetchSpear(url, access, range, []);
  assert.deepEqual(
    found.flatMap(html => parseSpear(html, [], range).posts).map(({ internalNo }) => internalNo),
    ['180'],
  );
  // 13日前は14ページ目から探し始める。
  assert.deepEqual(requested.slice(0, 2), [1, 14]);
});
