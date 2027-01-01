import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchFilt, parseFilt } from './filt.ts';

const bbsUrl = new URL('https://filtshibuya.com/bbs/');

interface Reply {
  no: number;
  date?: string;
  author?: string;
  body?: string;
}

interface Thread {
  no: number;
  visitDate: string;
  replies?: Reply[];
}

const reply = ({ no, date = '2026/12/31(木) 12:00', author = 'もも（女性）', body = '行きます' }: Reply) => `
  <div class="bbs-preview__row" id="bbs-reply-${no}">
    <div class="bbs-preview__meta">
      <span class="bbs-preview__author">
        投稿者：${author}
      </span>
      <span class="bbs-preview__date">${date}</span>
    </div>
    <div class="bbs-preview__body bbs-highlight-target" style="--txt:#ffffff">
      ${body}                      <a class="filt-bbs-present-link" href="https://filtshibuya.com/?filt_bbs_present=R-1">特典提示 ›</a>                    </div>
  </div>`;

/** 実際の掲示板と同じ形の「過去のBBS」のページを作る。 */
const archivePage = (threads: Thread[], lastPage = 1) => `<html><body><div class="bbs-list" data-q="">${threads
  .map(
    ({ no, visitDate, replies = [] }) => `<article data-visit-date="${visitDate}" class="bbs-item" id="bbs-${no}">
      <div class="bbs-item__bar"><div class="bbs-item__barTitle">来店予告</div></div>
      <div class="bbs-item__meta"><div class="bbs-item__author">投稿者：<span class="bbs-item__name">FILT</span></div></div>
      <div class="bbs-item__body bbs-highlight-target"><p>こちらに返信ください</p></div>
      ${replies.length ? `<div class="bbs-preview"><div class="bbs-preview__head">返信</div>${replies.map(reply).join('')}</div>` : ''}
    </article>`,
  )
  .join('')}
  <nav class="bbs-pagination">${Array.from(
    { length: lastPage },
    (_, index) => `<a class="bbs-page" href="#">${index + 1}</a>`,
  ).join('')}</nav></div></body></html>`;

/** 取得したURLの、掲示板URLからの相対パスと、返したページの番号を返す。 */
async function fetchedPages(threads: Thread[][], range: Parameters<typeof fetchFilt>[2]) {
  const htmls = threads.map(page => archivePage(page, threads.length));
  const requested: string[] = [];
  const access = async (href: string) => {
    const path = href.slice(bbsUrl.href.length);
    requested.push(path);
    return htmls[Number(path.match(/^page\/(\d+)\//)?.[1] ?? 1) - 1];
  };
  const pages = await fetchFilt(bbsUrl, access, range);
  return { requested, pages: pages.map(html => htmls.indexOf(html) + 1) };
}

test('来店日ごとのスレッドをイベントとして、店舗と除外投稿者を除いた返信を表示順に返す', () => {
  const html = archivePage([
    { no: 20, visitDate: '2027-01-01' },
    {
      no: 10,
      visitDate: '2026-12-31',
      replies: [
        { no: 101, date: '2026/12/28(月) 07:51', body: '花魁着たい！<br />\nでも夜になっちゃうかも' },
        { no: 102, author: 'りょう（髭）（男性）' },
        { no: 103, author: 'k&amp;h（カップル）' },
        { no: 104, author: '（指定なし）' },
        { no: 105, author: 'FILT（指定なし）' },
        { no: 106, author: '受付スタッフ（女性）' },
      ],
    },
  ]);
  const { events, posts } = parseFilt(html, ['受付スタッフ']);
  assert.deepEqual(events, [
    { internalNo: '20', visitDate: '2027-01-01' },
    { internalNo: '10', visitDate: '2026-12-31' },
  ]);
  assert.deepEqual(posts[0], {
    internalNo: '101',
    postedAt: new Date('2026-12-28T07:51:00+09:00'),
    authorName: 'もも',
    authorType: 'WOMAN',
    title: '',
    content: '花魁着たい！\nでも夜になっちゃうかも',
    eventNo: '10',
  });
  assert.deepEqual(
    posts
      .slice(1)
      .map(({ internalNo, authorName, authorType, content }) => [internalNo, authorName, authorType, content]),
    [
      ['102', 'りょう（髭）', 'MAN', '行きます'],
      ['103', 'k&h', 'CAPPLE', '行きます'],
      ['104', '名無し', 'OTHER', '行きます'],
    ],
  );
});

test('取得日付は投稿日時の5:00区切りで絞り込む', () => {
  const html = archivePage([
    {
      no: 10,
      visitDate: '2026-12-31',
      replies: [
        { no: 1, date: '2026/12/31(木) 04:59' },
        { no: 2, date: '2026/12/31(木) 05:00' },
        { no: 3, date: '2027/01/01(金) 04:59' },
        { no: 4, date: '2027/01/01(金) 05:00' },
      ],
    },
  ]);
  const numbers = (targetDate: string) => parseFilt(html, [], { targetDate }).posts.map(post => post.internalNo);
  assert.deepEqual(numbers('2026-12-30'), ['1']);
  assert.deepEqual(numbers('2026-12-31'), ['2', '3']);
  assert.deepEqual(numbers('2027-01-01'), ['4']);
});

test('登録済みの投稿がない場合と範囲を省略した場合は、最初のページだけを取得する', async () => {
  const threads = [
    [{ no: 2, visitDate: '2026-12-31', replies: [{ no: 9 }] }],
    [{ no: 1, visitDate: '2026-12-30', replies: [{ no: 8 }] }],
  ];
  assert.deepEqual(await fetchedPages(threads, {}), { requested: ['?archive=1'], pages: [1] });
});

test('登録済みの投稿Noより新しい返信が、最も古い来店日のスレッドになくなるページまで取得する', async () => {
  const threads = [
    [
      { no: 4, visitDate: '2027-01-01' },
      { no: 3, visitDate: '2026-12-31', replies: [{ no: 5 }, { no: 9 }] },
    ],
    [{ no: 2, visitDate: '2026-12-30', replies: [{ no: 4 }, { no: 7 }] }],
    [{ no: 1, visitDate: '2026-12-29', replies: [{ no: 3 }] }],
  ];
  assert.deepEqual((await fetchedPages(threads, { latestSavedNo: '9' })).requested, ['?archive=1']);
  assert.deepEqual(await fetchedPages(threads, { latestSavedNo: '7' }), {
    requested: ['?archive=1', 'page/2/?archive=1'],
    pages: [1, 2],
  });
  assert.deepEqual((await fetchedPages(threads, { latestSavedNo: '6' })).pages, [1, 2, 3]);
});

test('取得日付の前日より前の来店日が現れるまで調べ、その日の返信があるページだけを返す', async () => {
  const threads = [
    [{ no: 4, visitDate: '2027-01-01', replies: [{ no: 9, date: '2026/12/31(木) 12:00' }] }],
    [{ no: 3, visitDate: '2026-12-30', replies: [{ no: 8, date: '2026/12/30(水) 12:00' }] }],
    [
      // 来店日の翌日に付いた返信も対象とする。
      { no: 2, visitDate: '2026-12-29', replies: [{ no: 7, date: '2026/12/30(水) 14:08' }] },
      { no: 1, visitDate: '2026-12-28' },
    ],
    [{ no: 0, visitDate: '2026-12-27', replies: [{ no: 1, date: '2026/12/27(日) 12:00' }] }],
  ];
  assert.deepEqual(await fetchedPages(threads, { targetDate: '2026-12-30' }), {
    requested: ['?archive=1', 'page/2/?archive=1', 'page/3/?archive=1'],
    pages: [2, 3],
  });
  assert.deepEqual((await fetchedPages(threads, { targetDate: '2027-01-02' })).pages, []);
});

test('スレッド、来店日、投稿者名を読めない場合は失敗とする', async () => {
  await assert.rejects(fetchedPages([[]], {}), /スレッドが取得できません/);
  assert.throws(() => parseFilt(archivePage([{ no: 1, visitDate: '1月1日' }]), []), /来店日が取得できません/);
  const html = archivePage([{ no: 1, visitDate: '2027-01-01', replies: [{ no: 2, author: 'もも' }] }]);
  assert.throws(() => parseFilt(html, []), /投稿者名が取得できません/);
});
