import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchAgreeable, parseAgreeable } from './agreeable.ts';

const bbsUrl = new URL('https://agreeable.bar/topics/');

/** 実際の掲示板と同じ形の、スレッドの一覧とコメントのあるページを作る。 */
const listPage = (
  threads: Array<[no: number, date: string]>,
  lastPage = 1,
) => `<html><body><ul class="postlist">${threads
  .map(
    ([no, date]) => `<li>
      <div class="postlist-img"><a href="https://agreeable.bar/topics/${no}/"></a></div>
      <div class="postlist-txt">
        <p class="postlist-date"><time datetime="${date}">${date}</time></p>
        <a href="https://agreeable.bar/topics/${no}/"><h2 class="postlist-ttl">アグリーアブル！！</h2></a>
      </div></li>`,
  )
  .join('')}</ul>
  <ul class='pagination'><li><span class="page-numbers current">1</span></li>${Array.from(
    { length: lastPage - 1 },
    (_, index) => `<li><a class="page-numbers" href="#">${index + 2}</a></li>`,
  ).join('')}<li><a class="next page-numbers" href="#">→</a></li></ul></body></html>`;

interface Comment {
  no: number;
  date: string;
  name?: string;
  body?: string;
  staff?: boolean;
  replies?: string;
}

const comment = ({ no, date, name = 'ゆか', body = '行きます', staff, replies = '' }: Comment): string =>
  `<li class="comment ${staff ? 'byuser bypostauthor' : 'even'}" id="comment-${no}">
    <div id="div-comment-${no}" class="comment-body">
      <div class="comment-author vcard"><cite class="fn">${name}</cite> <span class="says">より:</span></div>
      <div class="comment-meta commentmetadata">
        <a href="https://agreeable.bar/topics/1/#comment-${no}">${date}</a>		</div>
      <div class='well well-sm'>${body}</div>
      <div class="reply"><a href="#">返信</a></div>
    </div>${replies && `<ul class="children">${replies}</ul>`}</li>`;

/** 2026年12月30日のスレッド。 */
const threadPage = (...comments: Comment[]) =>
  `<html><head><link rel="canonical" href="https://agreeable.bar/topics/45/" /></head><body><div class="comment">
    <p class="pagesubttl">2026年12月30日(水)<span>のご来店予告</span></p><ul class="comment-list">${comments.map(comment).join('')}</ul></div></body></html>`;

/** 取得したURLの、掲示板URLからの相対パスを返す。 */
async function requestedPaths(lists: string[], { targetDate, now }: { targetDate?: string; now?: string }) {
  const requested: string[] = [];
  const access = async (url: string) => {
    const path = url.slice(bbsUrl.href.length);
    requested.push(path);
    const page = path.match(/^page\/(\d+)\/$/)?.[1];
    return path && !page ? threadPage() : lists[Number(page ?? 1) - 1];
  };
  const pages = await fetchAgreeable(bbsUrl, access, { targetDate }, now ? new Date(now) : undefined);
  assert.equal(pages.length, requested.filter(path => /^\d/.test(path)).length);
  return requested;
}

const december = [
  listPage(
    [
      [45, '2026-12-30'],
      [44, '2026-12-29'],
      [43, '2026-12-28'],
    ],
    2,
  ),
  listPage(
    [
      [42, '2026-12-27'],
      [41, '2026-12-26'],
    ],
    2,
  ),
];

test('今日と前日のスレッドを開き、日付は5:00に切り替わる', async () => {
  const requested = (now: string) => requestedPaths(december, { now });
  assert.deepEqual(await requested('2026-12-30T04:59:59+09:00'), ['', '45/', '44/', '43/']);
  assert.deepEqual(await requested('2026-12-30T05:00:00+09:00'), ['', '45/', '44/']);
  assert.deepEqual(await requested('2026-12-31T04:59:59+09:00'), ['', '45/', '44/']);
});

test('新しいスレッドができるまでは、日付が過ぎても最新のスレッドを開く', async () => {
  assert.deepEqual(await requestedPaths(december, { now: '2027-01-02T12:00:00+09:00' }), ['', '45/']);
  const afterHoliday = [
    listPage([
      [46, '2027-01-03'],
      [45, '2026-12-30'],
      [44, '2026-12-29'],
    ]),
  ];
  assert.deepEqual(await requestedPaths(afterHoliday, { now: '2027-01-03T12:00:00+09:00' }), ['', '46/', '45/']);
  assert.deepEqual(await requestedPaths(afterHoliday, { now: '2027-01-04T12:00:00+09:00' }), ['', '46/']);
});

test('取得日付を指定した場合は、その日のスレッドだけを、一覧の古いページからも探す', async () => {
  const requested = (targetDate: string) => requestedPaths(december, { targetDate });
  assert.deepEqual(await requested('2026-12-29'), ['', '44/']);
  assert.deepEqual(await requested('2026-12-28'), ['', '43/']);
  assert.deepEqual(await requested('2026-12-27'), ['', 'page/2/', '42/']);
  assert.deepEqual(await requested('2026-12-20'), ['', 'page/2/']);
});

test('スレッドやコメント欄が見つからない場合は失敗とする', async () => {
  await assert.rejects(requestedPaths(['<html><body>準備中</body></html>'], {}), /スレッドが取得できません/);
  await assert.rejects(requestedPaths([listPage([[45, '']])], {}), /スレッドの日付が取得できません/);
  assert.throws(() => parseAgreeable('<html><body>準備中</body></html>', []), /コメント欄が取得できません/);
  const undated = threadPage().replace('2026年12月30日', '');
  assert.throws(() => parseAgreeable(undated, []), /スレッドの日付が取得できません/);
});

test('スレッドの日付をイベントの来店日とし、店舗と除外投稿者を除いた来店予告を表示順に返す', () => {
  const reply = comment({ no: 108, date: '2026年12月30日 23:58:00', name: 'AgreeAble', staff: true });
  const html = threadPage(
    {
      no: 107,
      date: '2026年12月30日 23:57:46',
      name: 'A &amp;S♀',
      body: '遅くなりましたが\r\nこれから\n伺います。',
      replies: reply,
    },
    { no: 106, date: '2026年12月30日 9:05:00', name: 'AgreeAble', staff: true },
    { no: 105, date: '2026年12月30日 09:04:00', name: '宣伝の人' },
    { no: 104, date: '2026年02月30日 09:03:00', name: 'ゆか' },
    { no: 103, date: '2026年12月30日 03:35:53', name: 'たま♂ 来店予告済み', body: '今日夜行きます。' },
  );
  const { events, posts } = parseAgreeable(html, ['宣伝']);
  assert.deepEqual(events, [{ internalNo: '45', visitDate: '2026-12-30' }]);
  assert.deepEqual(posts, [
    {
      internalNo: '107',
      postedAt: new Date('2026-12-30T23:57:46+09:00'),
      authorName: 'A &S♀',
      authorType: 'WOMAN',
      title: '',
      content: '遅くなりましたが\nこれから\n伺います。',
      eventNo: '45',
    },
    {
      internalNo: '104',
      postedAt: null,
      authorName: 'ゆか',
      authorType: 'OTHER',
      title: '',
      content: '行きます',
      eventNo: '45',
    },
    {
      internalNo: '103',
      postedAt: new Date('2026-12-30T03:35:53+09:00'),
      authorName: 'たま♂',
      authorType: 'MAN',
      title: '',
      content: '今日夜行きます。',
      eventNo: '45',
    },
  ]);
});

test('店舗がその日のスレッドに書き写す、後の日の来店予告を除く', () => {
  const isKept = (body: string, date = '2026年12月30日 12:00:00') =>
    parseAgreeable(threadPage({ no: 1, date, body }), []).posts.length === 1;
  for (const body of ['明日行きます', '明日の夜に♡', '新年は7日に伺います']) {
    assert.equal(isKept(body), false, body);
  }
  for (const body of ['30日に伺います', '水夜に行きます', '明日行く予定ですけど、今日も行きます', '来年もよろしく']) {
    assert.equal(isKept(body), true, body);
  }
  // 日付が変わった後の投稿の「明日」も、5:00までは次の日になる。
  assert.equal(isKept('明日行きます', '2026年12月31日 00:34:05'), false);
  // 5:00より前に作られたスレッドの「明日」は、スレッドの日付になる。
  assert.equal(isKept('明日行きます', '2026年12月30日 04:30:00'), true);
});

test('登録済みの投稿Noより新しい投稿を、投稿日時にかかわらずスレッドの日付の来店予告とする', () => {
  const html = threadPage(
    { no: 4, date: '2026年12月31日 05:00:00' },
    { no: 3, date: '2026年12月31日 04:59:59' },
    { no: 2, date: '2026年12月30日 05:00:00' },
    { no: 1, date: '2026年12月30日 04:59:59' },
  );
  const nos = (range: Parameters<typeof parseAgreeable>[2]) =>
    parseAgreeable(html, [], range).posts.map(post => post.internalNo);
  assert.deepEqual(nos({ targetDate: '2026-12-30' }), ['4', '3', '2', '1']);
  assert.deepEqual(nos({ latestSavedNo: '2' }), ['4', '3']);
});

test('承認待ちのコメントがあっても失敗とせず、公開されているコメントだけを返す', () => {
  const date = '2026年12月30日 12:00:00';
  const html = threadPage({ no: 2, date }, { no: 1, date }).replace(
    /<div class='well well-sm'>行きます<\/div>/,
    '<em class="comment-awaiting-moderation">承認待ちです。</em>行きます',
  );
  assert.deepEqual(
    parseAgreeable(html, []).posts.map(post => post.internalNo),
    ['1'],
  );
});
