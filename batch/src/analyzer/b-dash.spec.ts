import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchBDash, parseBDash } from './b-dash.ts';

const bbsUrl = new URL('https://b-dash.bar/topics/');

/** 実際の掲示板と同じ形の、スレッドの一覧とコメントのあるページを作る。 */
const listPage = (threads: Array<[no: number, title: string]>, lastPage = 1) =>
  `<html><body><ul id="list-topics">${threads
    .map(
      ([no, title]) => `<li class="clearfix u-mb-xl">
        <div class="pull-left"><a href="https://b-dash.bar/topics/${no}/"></a></div>
        <div class="h4">${title}</div><div class="small">来店予告	(70)</h2></div>
        <div class="hidden-xs"><p>本日12/1のイベントのお知らせです！！</p></div>
        <div class="u-mt-lg list-topics-btn"><a href="https://b-dash.bar/topics/${no}/" class="btn btn-sm">詳細を見る</a></div></li>`,
    )
    .join('')}</ul><span class="page-numbers current">1</span>
    <a class="page-numbers" href="#">${lastPage}</a><a class="next page-numbers" href="#">次へ &raquo;</a></body></html>`;

interface Comment {
  no: number;
  date?: string;
  name?: string;
  body?: string;
  staff?: boolean;
  pending?: boolean;
  replies?: string;
}

const comment = ({
  no,
  date = '2026年12月30日 12:00:00',
  name = 'ゆか',
  body = '行きます',
  staff,
  pending,
  replies = '',
}: Comment): string =>
  `<li class="comment ${staff ? 'byuser bypostauthor' : 'even'}" id="comment-${no}">
    <div id="div-comment-${no}" class="comment-body">
      <div class="comment-author vcard"><cite class="fn">${name}</cite> <span class="says">より:</span></div>
      ${pending ? '<em class="comment-awaiting-moderation">承認待ちです。</em><br />' : ''}
      <div class="comment-meta commentmetadata"><a href="#comment-${no}">${date}</a>		</div>
      ${pending ? body : `<div class='well well-sm'>${body}</div>`}
      <div class="reply"><a href="#">返信</a></div>
    </div>${replies && `<ul class="children">${replies}</ul>`}</li>`;

const threadPage = (
  comments: Comment[],
  { title = '12月30日（水）のB-DASH！！', published = '2026/12/30 水曜日' } = {},
) => `<html><head><link rel="canonical" href="https://b-dash.bar/topics/45/" /></head><body>
    <h1><img alt="B-dash"></h1><div class="single-topics-head"><h1 class="h2">${title}</h1></div>
    <div class="single-topics-notice-list"><h2 class="h4">${published}のご来店予告</h2>
    <ul class="list-comment">${comments.map(comment).join('')}</ul></div></body></html>`;

/** 取得したURLの、掲示板URLからの相対パスを返す。 */
async function requestedPaths(lists: string[], { targetDate, now }: { targetDate?: string; now: string }) {
  const requested: string[] = [];
  const access = async (url: string) => {
    const path = url.slice(bbsUrl.href.length);
    requested.push(path);
    const page = path.match(/^page\/(\d+)\/$/)?.[1];
    return path && !page ? threadPage([]) : lists[Number(page ?? 1) - 1];
  };
  await fetchBDash(bbsUrl, access, { targetDate }, new Date(now));
  return requested;
}

const newYear = [
  listPage(
    [
      [46, '1月2日（土）のB-DASH！！'],
      [47, '年末年始の営業のお知らせ'],
      [45, '12月30日（水）のB-DASH！！'],
      [44, '12月29日（火）のB-DASH！！'],
    ],
    2,
  ),
  listPage([[43, '12月28日（月）のB-DASH！！']], 2),
];

test('タイトルの日付で今日と前日のスレッドを開き、年をまたいでも5:00に切り替わる', async () => {
  const requested = (now: string) => requestedPaths(newYear, { now });
  // 休業日の間は、次のスレッドができるまで書き込まれていた12月30日のスレッドも開く。
  assert.deepEqual(await requested('2027-01-02T04:59:59+09:00'), ['', '46/', '45/']);
  assert.deepEqual(await requested('2027-01-02T05:00:00+09:00'), ['', '46/', '45/']);
  assert.deepEqual(await requested('2027-01-03T04:59:59+09:00'), ['', '46/', '45/']);
  assert.deepEqual(await requested('2027-01-03T05:00:00+09:00'), ['', '46/']);
});

test('取得日付を指定した場合は、その日のスレッドだけを、一覧の古いページからも探す', async () => {
  const requested = (targetDate: string) => requestedPaths(newYear, { targetDate, now: '2027-01-02T12:00:00+09:00' });
  assert.deepEqual(await requested('2026-12-29'), ['', '44/']);
  assert.deepEqual(await requested('2026-12-28'), ['', 'page/2/', '43/']);
  assert.deepEqual(await requested('2027-01-01'), ['']);
});

test('スレッドや日付、コメント欄が見つからない場合は失敗とする', async () => {
  const now = '2027-01-02T12:00:00+09:00';
  await assert.rejects(requestedPaths(['<html><body>準備中</body></html>'], { now }), /スレッドが取得できません/);
  assert.throws(() => parseBDash('<html><body>準備中</body></html>', []), /コメント欄が取得できません/);
  for (const options of [{ title: 'お知らせ' }, { published: '' }]) {
    assert.throws(() => parseBDash(threadPage([], options), []), /スレッドの日付が取得できません/);
  }
});

test('来店日は見出しの公開日ではなくタイトルの日付とし、年は公開日に最も近い年とする', () => {
  const visitDate = (title: string, published: string) =>
    parseBDash(threadPage([], { title, published }), []).events[0].visitDate;
  assert.equal(visitDate('1月2日（土）のB-DASH！！', '2027/01/01 金曜日'), '2027-01-02');
  assert.equal(visitDate('1月1日（金）のB-DASH！！', '2026/12/31 木曜日'), '2027-01-01');
});

test('店舗・除外投稿者・返信・承認待ちを除いた来店予告を、登録済みの投稿Noより古い番号も含めて返す', () => {
  const html = threadPage([
    { no: 109, name: 'はや', pending: true },
    {
      no: 108,
      name: 'A &amp;S♀',
      body: '夜\r\n行きます',
      date: '2026年12月31日 01:02:03',
      replies: comment({ no: 110, name: 'B-DASH', staff: true }),
    },
    { no: 107, name: 'B-DASH', staff: true },
    // 店舗は、ログインせずに投稿することもある。
    { no: 106, name: 'B-DASH' },
    { no: 105, name: '宣伝の人' },
    { no: 104, name: 'B-DASH好き♂', date: '2026年12月20日 06:54:09' },
  ]);
  const { events, posts } = parseBDash(html, ['宣伝'], { latestSavedNo: '107' });
  assert.deepEqual(events, [{ internalNo: '45', visitDate: '2026-12-30' }]);
  assert.deepEqual(posts, [
    {
      internalNo: '108',
      postedAt: new Date('2026-12-31T01:02:03+09:00'),
      authorName: 'A &S♀',
      authorType: 'WOMAN',
      title: '',
      content: '夜\n行きます',
      eventNo: '45',
    },
    {
      internalNo: '104',
      postedAt: new Date('2026-12-20T06:54:09+09:00'),
      authorName: 'B-DASH好き♂',
      authorType: 'MAN',
      title: '',
      content: '行きます',
      eventNo: '45',
    },
  ]);
});

test('後の日の来店予告は書き写されないため、本文の日付を来店日とするようイベントから外す', () => {
  const eventNo = (body: string, date?: string) => parseBDash(threadPage([{ no: 1, body, date }]), []).posts[0].eventNo;
  assert.equal(eventNo('31日夜伺う予定です！'), null);
  assert.equal(eventNo('明日夜行きます'), null);
  assert.equal(eventNo('30日夜行きます'), '45');
  // 5:00より前の「明日」は、その日のスレッドの日付になる。
  assert.equal(eventNo('明日行きます', '2026年12月30日 04:59:59'), '45');
  assert.equal(eventNo('明日行きます', '2026年12月30日 05:00:00'), null);
});
