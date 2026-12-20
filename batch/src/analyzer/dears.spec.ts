import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dearsPageUrl, fetchDears, parseDears } from './dears.ts';

/** 実際の掲示板と同じ形の投稿を作る。性別がない投稿は店舗の返信と同じ形にする。 */
const box = (no: number, time: string, author = '投稿者', gender = '女性', body = '<p>行きます</p>') => `
    <div id="comment-${no}" class="bbs-box">
        <div class="m_bordered bbs_table">
				<div>
                    <div class="bbs-header">
                        <div class="author">${author}</div>
                        <div class="type">
                            <div class="data">
                                ${time.split(' ')[0]}                                ${time.split(' ')[1]}                            </div>
                            <div class="gender">
                                ${gender ? `<span class="comment-type">${gender}</span>` : '<span class="comment-type-non"> </span>'}
                            </div>
                        </div>
                    </div>
                    <span></span>
        </div><!-- comment-meta -->

            ${body}
        </div>
    </div>`;
const reply = (no: number, time: string) =>
  `<ul class="children">${box(no, time, 'Dears', '', '<p>ご来店予告ありがとうございます。<br>\nお待ちしております。</p>')}</ul>`;
const page = (current: number | null, ...posts: string[]) => `<html><body><div id="comments" class="comments">
  <form><textarea name="comment"></textarea><p>フォーム</p></form>
  <div class="comments-content">${posts.join('\n')}
    ${current ? `<div class="pagination"><a class="page-numbers" href="#">1</a><span aria-current="page" class="page-numbers current">${current}</span></div>` : ''}
  </div></div></body></html>`;

test('投稿と店舗の返信を表示順に返し、除外投稿者・性別・本文の改行を読み取る', () => {
  const html = page(
    470,
    box(14424, '2026.12.19 23:16', 'いっせー', '男性', '<p>23:30すぎに<br>\n行きます</p>\n<p>よろしく</p>'),
    reply(14425, '2026.12.19 23:17'),
    box(14418, '2026.12.19 22:26', 'M', 'カップル'),
  );
  assert.deepEqual(parseDears(html, ['Dears']), [
    {
      internalNo: '14424',
      authorName: 'いっせー',
      authorType: 'MAN',
      postedAt: new Date('2026-12-19T14:16:00Z'),
      title: '',
      content: '23:30すぎに\n行きます\nよろしく',
    },
    {
      internalNo: '14418',
      authorName: 'M',
      authorType: 'CAPPLE',
      postedAt: new Date('2026-12-19T13:26:00Z'),
      title: '',
      content: '行きます',
    },
  ]);
  const wrapped = page(1, box(1, '2026.12.19 23:16', 'A', '男性', '<p>see\n you<br />\nlater</p>'));
  assert.equal(parseDears(wrapped, [])[0]?.content, 'see you\nlater');
  const [storeReply] = parseDears(html, []).filter(({ authorName }) => authorName === 'Dears');
  assert.equal(storeReply?.authorType, 'OTHER');
  assert.equal(storeReply?.content, 'ご来店予告ありがとうございます。\nお待ちしております。');
});

test('番号・投稿者名・本文が不正なときは失敗し、存在しない日時は補完しない', () => {
  const html = page(1, box(1, '2026.12.19 23:16'));
  for (const [broken, reason] of [
    [html.replace('comment-1', 'comment-x'), /掲示板内番号/],
    [html.replace('投稿者', ' '), /投稿者名/],
    [html.replace('<p>行きます</p>', ''), /本文/],
    ['  ', /HTMLが空/],
  ] as const) {
    assert.throws(() => parseDears(broken, []), reason);
  }
  for (const value of ['2026.02.30 20:04', '2026.12.19 24:00', '不明 です']) {
    assert.equal(parseDears(page(1, box(1, value)), [])[0]?.postedAt, null);
  }
});

test('取得日付は日本時間の5:00で区切り、登録済みの投稿No以下の投稿は返さない', () => {
  const html = page(
    1,
    box(4, '2026.12.20 05:00'),
    box(3, '2026.12.20 04:59'),
    box(2, '2026.12.19 05:00'),
    box(1, '2026.12.19 04:59'),
  );
  const nos = (range: Parameters<typeof parseDears>[2]) =>
    parseDears(html, [], range).map(({ internalNo }) => internalNo);
  assert.deepEqual(nos({ targetDate: '2026-12-19' }), ['3', '2']);
  assert.deepEqual(nos({ targetDate: '2026-12-20' }), ['4']);
  assert.deepEqual(nos({ latestSavedNo: '2' }), ['4', '3']);
});

test('ページ番号から comment-page-N/ のURLを作る', () => {
  assert.equal(dearsPageUrl(new URL('https://example.org/bbs/'), 469), 'https://example.org/bbs/comment-page-469/');
  assert.equal(dearsPageUrl(new URL('https://example.org/bbs?x=1#c'), 2), 'https://example.org/bbs/comment-page-2/');
});

/**
 * 1日に postsPerDay 件ずつ投稿され、最新の投稿が 2026-12-20 05:30 の掲示板を作る。
 * 各投稿に店舗が返信し、ページ番号は最古の 1 から振られて、掲示板URLは最新のページを表示する。
 */
function fakeBbs(totalPosts: number, postsPerDay: number) {
  const latest = Date.parse('2026-12-19T20:30:00Z');
  const time = (at: number) => {
    const local = new Date(at + 9 * 3_600_000).toISOString();
    return `${local.slice(0, 10).replaceAll('-', '.')} ${local.slice(11, 16)}`;
  };
  const posts = Array.from({ length: totalPosts }, (_, i) => {
    const at = latest - Math.floor(i / postsPerDay) * 86_400_000 - (i % postsPerDay) * 60_000;
    const no = (totalPosts - i) * 2;
    return box(no, time(at)) + reply(no + 1, time(at + 30_000));
  });
  // 新しい順に並べ、最古の投稿から15件ずつ 1 ページ目にする。
  const pageCount = Math.ceil(totalPosts / 15);
  const pages = Array.from({ length: pageCount }, (_, i) => {
    const pageNo = i + 1;
    const end = totalPosts - i * 15;
    return page(pageNo, ...posts.slice(Math.max(0, end - 15), end));
  });
  const url = new URL('https://example.org/bbs/');
  const requested: number[] = [];
  const access = async (href: string) => {
    const pageNo = href === url.href ? pageCount : Number(href.match(/comment-page-(\d+)\/$/)?.[1]);
    requested.push(pageNo);
    return pages[pageNo - 1] ?? page(null);
  };
  return { url, access, requested, pageCount };
}

test('最新のページは掲示板URLのまま取得し、そのページ番号から1ずつ減らして遡る', async () => {
  const bbs = fakeBbs(100, 45);
  // 投稿Noは偶数、返信は奇数で、最新の投稿は 200。
  const pages = await fetchDears(bbs.url, bbs.access, { latestSavedNo: '150' });
  assert.deepEqual(bbs.requested, [7, 6, 5]);
  assert.deepEqual(
    pages.flatMap(html => parseDears(html, ['Dears'], { latestSavedNo: '150' })).map(({ internalNo }) => internalNo),
    Array.from({ length: 25 }, (_, i) => String(200 - i * 2)),
  );
  const latest = fakeBbs(100, 45);
  assert.equal((await fetchDears(latest.url, latest.access, {})).length, 1);
  assert.deepEqual(latest.requested, [7]);
});

test('登録済みの投稿Noより古い投稿がないまま1ページ目に届いたら止める', async () => {
  const bbs = fakeBbs(40, 45);
  const pages = await fetchDears(bbs.url, bbs.access, { latestSavedNo: '0' });
  assert.deepEqual(bbs.requested, [3, 2, 1]);
  assert.equal(pages.length, 3);
});

test('取得日付を指定すると、その日の投稿がある連続したページだけを返す', async () => {
  const { url, access, requested } = fakeBbs(1500, 30);
  const range = { targetDate: '2026-12-15' };
  const pages = await fetchDears(url, access, range);
  const posts = pages.flatMap(html => parseDears(html, ['Dears'], range));
  assert.equal(posts.length, 30);
  assert.equal(new Set(posts.map(({ internalNo }) => internalNo)).size, 30);
  assert.ok(requested.every(pageNo => pageNo >= 1 && pageNo <= 100));
  // 全ページを順に読まず、二分探索で見つける。
  assert.ok(requested.length < 20, `${requested.length} pages`);
});

test('最古の投稿より前の日付や未来の日付では、投稿のページを返さない', async () => {
  for (const targetDate of ['2026-11-01', '2026-12-21']) {
    const { url, access } = fakeBbs(100, 45);
    assert.deepEqual(await fetchDears(url, access, { targetDate }), []);
  }
});

test('ページ送りがない掲示板は1ページだけとみなす', async () => {
  const url = new URL('https://example.org/bbs/');
  const requested: string[] = [];
  const html = page(null, box(2, '2026.12.19 23:16'));
  const pages = await fetchDears(url, async href => (requested.push(href), html), { latestSavedNo: '0' });
  assert.deepEqual(requested, [url.href]);
  assert.equal(pages.length, 1);
});
