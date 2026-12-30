import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readVisitDate } from './visit-date.ts';

/** 2026-12-27 は日曜日。 */
const sunday = '2026-12-27T14:00:00+09:00';

const visitDate = (
  content: string,
  { title = '', postedAt = sunday as string | null, eventDate = null as string | null } = {},
) =>
  readVisitDate(
    { title, content },
    { postedAt: postedAt === null ? null : new Date(postedAt), createdAt: new Date(sunday), eventDate },
  )?.visitDate ?? null;

test('来店日の記載がなければ、イベントの来店日か投稿日とする', () => {
  assert.equal(visitDate('行きます'), '2026-12-27');
  assert.equal(visitDate('行きます', { eventDate: '2026-12-30' }), '2026-12-30');
  assert.equal(visitDate('行きます', { postedAt: null }), '2026-12-27');
});

test('曜日の略記は、投稿日以降で最も近いその曜日とする', () => {
  for (const [title, expected] of [
    ['月昼', '2026-12-28'],
    ['金夜', '2027-01-01'],
    ['日夜', '2026-12-27'],
    ['土昼、土夜', '2027-01-02'],
    ['最後の月昼', '2026-12-28'],
  ]) {
    assert.equal(visitDate('行きます', { title }), expected, title);
  }
  // 閉店後の投稿は、日本時間の5:00までは前日の投稿として数える。
  assert.equal(visitDate('火夜に伺います', { postedAt: '2026-12-29T01:31:00+09:00' }), '2026-12-29');
  assert.equal(visitDate('月夜に伺います', { postedAt: '2026-12-29T04:59:59+09:00' }), '2026-12-28');
  assert.equal(visitDate('月夜に伺います', { postedAt: '2026-12-29T05:00:00+09:00' }), '2027-01-04');
});

test('曜日ではない言葉は投稿日のままとする', () => {
  for (const content of [
    '本日夜に伺います',
    '今日昼から行きます',
    '10日ぶりに行きます',
    '3日間ずっと行きます',
    '月に2日ほど行きます',
    '今月昼は初めて行きます',
    '月夜がきれい',
  ]) {
    assert.equal(visitDate(content), '2026-12-27', content);
  }
});

test('「明日」の来店は投稿日の翌日とし、人数を数える文から除く', () => {
  for (const content of ['明日伺います', '明日スタートから行きます', 'あした参加します', '明日仕事終わりに伺います']) {
    assert.equal(visitDate(content), '2026-12-28', content);
  }
  for (const content of [
    '明日仕事終わりに！',
    '明日の夜に♡',
    '明日の夜。少し行こうかなと思っています',
    '体調も良くなりましたので明日昼来ます',
    '明日昼から行けそうです。',
    '明日イベ後に寄れましたら。',
  ]) {
    assert.equal(visitDate(content), '2026-12-28', content);
  }
  assert.equal(visitDate('伺います', { title: '明日昼' }), '2026-12-28');
  assert.equal(visitDate('日中お伺いします', { title: '明日(12/28)' }), '2026-12-28');
  assert.equal(visitDate('明日行きます', { postedAt: '2026-12-29T00:27:00+09:00' }), '2026-12-29');
  assert.equal(visitDate('明日行きます', { postedAt: '2026-12-29T05:00:00+09:00' }), '2026-12-30');
  const result = readVisitDate(
    { title: '明日', content: '明日伺います' },
    { postedAt: new Date(sunday), createdAt: new Date(sunday), eventDate: null },
  );
  assert.deepEqual(result?.text, { title: '', content: '伺います' });
});

test('日付と曜日の来店は、投稿日から14日以内のその日とし、人数を数える文から除く', () => {
  for (const [content, expected] of [
    ['30日昼間頃伺わせていただきます！', '2026-12-30'],
    ['1/9の18:00くらいに東京からうかがいます', '2027-01-09'],
    ['1月9日に行きます', '2027-01-09'],
    ['１２／２９に行きます', '2026-12-29'],
    ['27日の夜行きます', '2026-12-27'],
    ['火曜日の夜の部伺います', '2026-12-29'],
    ['明日28日に行きます', '2026-12-28'],
  ]) {
    assert.equal(visitDate(content), expected, content);
  }
  for (const [title, expected] of [
    ['12/29昼', '2026-12-29'],
    ['28日夜', '2026-12-28'],
    ['水曜朝', '2026-12-30'],
    ['1/10昼', '2027-01-10'],
  ]) {
    assert.equal(visitDate('お伺いします', { title }), expected, title);
  }
  // 日付が変わっても、日本時間の5:00までは前日の投稿として数える。
  assert.equal(visitDate('29日に行きます', { postedAt: '2026-12-30T04:59:59+09:00' }), '2026-12-29');
  assert.equal(visitDate('29日に行きます', { postedAt: '2026-12-30T05:00:00+09:00' }), null);
  assert.equal(visitDate('29日に行きます', { eventDate: '2026-12-29' }), '2026-12-29');
  assert.equal(visitDate('30日に行きます', { eventDate: '2026-12-29' }), null);
  const result = readVisitDate(
    { title: '12/29昼', content: '火曜日に伺います' },
    { postedAt: new Date(sunday), createdAt: new Date(sunday), eventDate: null },
  );
  assert.deepEqual(result?.text, { title: '昼', content: 'に伺います' });
});

test('イベントへの返信は、記載がイベントの来店日と一致する場合だけ読む', () => {
  assert.equal(visitDate('明日行きます', { eventDate: '2026-12-28' }), '2026-12-28');
  assert.equal(visitDate('月昼に行きます', { eventDate: '2026-12-28' }), '2026-12-28');
  assert.equal(visitDate('明日行きます', { eventDate: '2026-12-29' }), null);
  // 「今日」と「明日」が並んでいても、「明日」がイベントの来店日ならその予告とみなす。
  assert.equal(visitDate('今日納めるつもりが明日もお伺いしそうです', { eventDate: '2026-12-28' }), '2026-12-28');
  assert.equal(visitDate('明日行く予定ですけど、今日も行きます'), null);
  assert.equal(visitDate('火夜に行きます', { eventDate: '2026-12-28' }), null);
});

test('来店日を1つに決められない投稿は読まない', () => {
  for (const content of [
    '金夜か土昼に行きます',
    '今日は休みます。明日行きます',
    '明日は仕事なので早めに行きます',
    '明日は早いから少しだけ行きます',
    '明日が楽しみ',
    '26日に行きました',
    '1/11に行きます',
    '13/45に行きます',
    '1月6日をもって、しばらく離れます。残りの夜に行きます',
    '29日は仕事なので30日に行きます',
    '月昼か、明後日ではなく明日の番組を見て行きます。火夜',
  ]) {
    assert.equal(visitDate(content), null, content);
  }
  assert.equal(visitDate('明日行きます', { postedAt: null }), null);
  // 昼が過ぎてからの当日の「昼」は、来店の報告か次の週か判断できない。
  assert.equal(visitDate('日昼', { postedAt: '2026-12-27T17:59:59+09:00' }), '2026-12-27');
  assert.equal(visitDate('日昼', { postedAt: '2026-12-27T18:00:00+09:00' }), null);
  assert.equal(visitDate('日昼', { postedAt: '2026-12-28T04:00:00+09:00' }), null);
});
