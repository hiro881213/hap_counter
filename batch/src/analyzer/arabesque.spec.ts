import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchArabesque, parseArabesque } from './arabesque.ts';
import { commentHtml, requestedPaths as requestPaths, type FakeComment } from './daily-thread-bbs-testing.ts';

const bbsUrl = new URL('https://arabesque.jpn.com/topics/');

/** 実際の掲示板と同じ形の、スレッドの一覧とコメントのあるページを作る。 */
const listPage = (threads: Array<[no: number, title: string]>) =>
  `<html><body><ul id="list-topics">${threads
    .map(
      ([no, title]) => `<li class="clearfix u-mb-xl">
        <div class="pull-left"><a href="${bbsUrl.href}${no}/"><img alt=""></a></div>
        <div class="h4">${title}</div><div class="small">来店予告	(52)</h2></div>
        <div class="hidden-xs"><p>昼の部/夜の部のおしらせです！</p></div>
        <div class="u-mt-lg"><a href="${bbsUrl.href}${no}/" class="btn btn-sm">詳細を見る</a></div></li>`,
    )
    .join('')}</ul><div class="archive-pager"></div></body></html>`;

const threadPage = (comments: FakeComment[], title = '【1月2日(土)のお知らせ！】') =>
  `<html><head><link rel="canonical" href="${bbsUrl.href}5412/" /></head><body>
    <h1 class="h2 u-mb-xl f-min">${title}</h1>
    <div class="single-topics-notice-list"><h2 class="h4">2027/01/02 土曜日のご来店予告</h2>
    <ul class="list-comment">${comments.map(commentHtml).join('')}</ul></div></body></html>`;

const requestedPaths = (threads: Array<[no: number, title: string]>, options: { targetDate?: string; now: string }) =>
  requestPaths(fetchArabesque, bbsUrl, [listPage(threads)], options);

const today: [number, string] = [5412, '【1月2日(土)のお知らせ！】'];
const notice: [number, string] = [5409, '【年始のお知らせ】'];

test('日付のないお知らせを除いて当日のスレッドを開き、翌日の5:00より前も同じスレッドを開く', async () => {
  for (const now of ['2027-01-02T05:00:00+09:00', '2027-01-03T04:59:59+09:00']) {
    assert.deepEqual(await requestedPaths([today, notice], { now }), ['', '5412/']);
  }
});

test('取得日付を指定した場合はその日のスレッドだけを開き、残っていない日は投稿なしとする', async () => {
  const requested = (targetDate: string) =>
    requestedPaths([today, notice], { targetDate, now: '2027-01-02T12:00:00+09:00' });
  assert.deepEqual(await requested('2027-01-02'), ['', '5412/']);
  assert.deepEqual(await requested('2027-01-01'), ['']);
});

test('お知らせだけの日は投稿なしとし、一覧そのものがない場合は失敗とする', async () => {
  const now = '2027-01-01T12:00:00+09:00';
  assert.deepEqual(await requestedPaths([notice], { now }), ['']);
  await assert.rejects(requestedPaths([], { now }), /スレッドが取得できません/);
});

test('店舗・除外投稿者・返信・登録済みを除いた来店予告を返す', () => {
  const html = threadPage([
    {
      no: 109,
      name: 'みや♀',
      body: '行くかも',
      date: '2027年1月2日 11:04 PM',
      replies: [{ no: 110, name: 'ARABESQUE', staff: true }],
    },
    // 店舗がログインせずに投稿した場合も除く。
    { no: 108, name: 'ARABESQUE' },
    { no: 107, name: '宣伝の人' },
    { no: 106, name: 'yuu♂' },
  ]);
  const { events, posts } = parseArabesque(html, ['宣伝'], { latestSavedNo: '106' });
  assert.deepEqual(events, [{ internalNo: '5412', visitDate: '2027-01-02' }]);
  assert.deepEqual(posts, [
    {
      internalNo: '109',
      postedAt: new Date('2027-01-02T23:04:00+09:00'),
      authorName: 'みや♀',
      authorType: 'WOMAN',
      title: '',
      content: '行くかも',
      eventNo: '5412',
    },
  ]);
});

test('12時間表記の投稿日時を読み、0時台と12時台を区別する', () => {
  const postedAt = (date: string) => parseArabesque(threadPage([{ no: 1, date }]), []).posts[0].postedAt;
  assert.deepEqual(postedAt('2027年1月2日 6:08 AM'), new Date('2027-01-02T06:08:00+09:00'));
  assert.deepEqual(postedAt('2027年1月2日 12:04 PM'), new Date('2027-01-02T12:04:00+09:00'));
  assert.deepEqual(postedAt('2027年1月3日 12:30 AM'), new Date('2027-01-03T00:30:00+09:00'));
});

test('「明日」の来店予告は、5:00を境に当日か翌日の来店とし、翌日の場合はイベントから外す', () => {
  const eventNo = (date: string) =>
    parseArabesque(threadPage([{ no: 1, body: '明日行きます', date }]), []).posts[0].eventNo;
  assert.equal(eventNo('2027年1月2日 4:59 AM'), '5412');
  assert.equal(eventNo('2027年1月2日 5:00 AM'), null);
});

test('スレッドの日付が読めない場合は失敗とする', () => {
  assert.throws(() => parseArabesque(threadPage([], '【お知らせ】'), []), /スレッドの日付が取得できません/);
});
