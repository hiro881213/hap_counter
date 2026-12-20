import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchRomantic, parseRomantic, romanticPageUrl } from './romantic.ts';

const uploads = 'https://osaka-romantic.com/wp-content/uploads/2025/07';

/** 実際の掲示板と同じ形の投稿（bbPress の返信）を作る。画面の「No.」は投稿IDと無関係な値にする。 */
const reply = (
  postId: number,
  time: string,
  author = '投稿者',
  icon = 'onna.jpg',
  body = '<p>行きます</p>',
  title = '',
) => `
<div class="loop-item-0 user-id-0 bbp-parent-forum-583 bbp-parent-topic-583 bbp-reply-position-${90000 - postId} odd  post-${postId} reply type-reply status-publish hentry">
	<div class="bbp-reply-content anon">
        <span class="orig-title">${title}</span>
<img decoding="async" src="${uploads}/${encodeURIComponent(icon)}" class="orig-img" alt="">
		<span style="color:#800000">${body}
</span>
        <div class="orig-meta-box">
        <img decoding="async" src="${uploads}/user.png" class="orig-user-img" alt="">
                        <span class="bbp-author-name">${author}</span>
        <img decoding="async" src="${uploads}/time.png" class="orig-time-img" alt="">
        <span class="bbp-reply-post-date">${time}</span>
        <span class="bbp-reply-permalink">No.${90000 - postId}</span>
        </div>
	</div><!-- .bbp-reply-content -->
</div><!-- .reply -->`;
const storeReply = (postId: number, time: string) =>
  reply(postId, time, '大阪　RED DRAGON', 'アイコン.png', '<p>ご来店お待ちしております！</p>', 'さん');

/** ページ送りに current と最後のページ番号（3桁区切り）を載せた掲示板のページを作る。 */
const page = (current: number | null, last: number | null, ...posts: string[]) => `<html><body>
<div id="bbpress-forums" class="bbpress-wrapper">
<ul id="bbp-topic-583-lead" class="bbp-lead-topic"><li class="bbp-body">
  <div id="post-583" class="post-583 topic type-topic"><div class="bbp-topic-author"><span class="bbp-author-name">osaka-romantic</span></div>
  <div class="bbp-topic-content"><p>来店予告掲示板です</p></div></div></li></ul>
<form><textarea name="bbp_reply_content"></textarea><select name="icon"><option value="otoko.jpg">男性</option></select></form>
<ul id="topic-583-replies" class="forums bbp-replies"><li class="bbp-header"><div class="bbp-reply-author">投稿者</div></li>
<li class="bbp-body">${posts.join('\n')}</li></ul>
${
  current && last
    ? `<div class="orig-pagination"><span aria-current="page" class="page-numbers current">${current.toLocaleString('en')}</span>
<a class="page-numbers" href="#">${last.toLocaleString('en')}</a><a class="next page-numbers" href="#">→</a></div>`
    : ''
}
</div></body></html>`;

test('投稿を表示順に返し、店舗の返信と除外投稿者を除いて、タイトル・性別・本文の改行を読み取る', () => {
  const html = page(
    1,
    1904,
    storeReply(31777, '2026/12/20(日) 21:03'),
    reply(
      31776,
      '2026/12/20(日) 21:03',
      'H &amp; R',
      'onna.jpg',
      '<p>今から女2人で<br>\n行きます！！</p>\n<p>よろしく</p>',
    ),
    reply(31770, '2026/12/20(日) 19:51', 'たっぴー', 'otoko.jpg', '<p>初めて行きます</p>', '初見です。'),
    reply(31760, '2026/12/20(日) 13:13', 'M', 'couple.jpg'),
    reply(31750, '2026/12/20(日) 12:00', 'なし', 'fumei.gif'),
    reply(31740, '2026/12/20(日) 11:00', 'スタッフ', 'otoko.jpg'),
    reply(1, '2025/7/24(木) 12:31', '管理', 'kanri.jpg'),
  );
  assert.deepEqual(parseRomantic(html, ['スタッフ']), [
    {
      internalNo: '31776',
      authorName: 'H & R',
      authorType: 'WOMAN',
      postedAt: new Date('2026-12-20T12:03:00Z'),
      title: '',
      content: '今から女2人で\n行きます！！\nよろしく',
    },
    {
      internalNo: '31770',
      authorName: 'たっぴー',
      authorType: 'MAN',
      postedAt: new Date('2026-12-20T10:51:00Z'),
      title: '初見です。',
      content: '初めて行きます',
    },
    {
      internalNo: '31760',
      authorName: 'M',
      authorType: 'CAPPLE',
      postedAt: new Date('2026-12-20T04:13:00Z'),
      title: '',
      content: '行きます',
    },
    {
      internalNo: '31750',
      authorName: 'なし',
      authorType: 'OTHER',
      postedAt: new Date('2026-12-20T03:00:00Z'),
      title: '',
      content: '行きます',
    },
  ]);
});

test('投稿ID・投稿者名・本文が不正なときは失敗し、存在しない日時は補完しない', () => {
  const html = page(1, 1, reply(1, '2026/12/20(日) 21:03'));
  for (const [broken, reason] of [
    [html.replace(' post-1 ', ' post-x '), /掲示板内番号/],
    [html.replace('投稿者</span>\n', ' </span>\n'), /投稿者名/],
    [html.replace('<p>行きます</p>', ''), /本文/],
    ['  ', /HTMLが空/],
  ] as const) {
    assert.throws(() => parseRomantic(broken, []), reason);
  }
  for (const value of ['2026/2/30(月) 20:04', '2026/12/19(土) 24:00', '不明']) {
    assert.equal(parseRomantic(page(1, 1, reply(1, value)), [])[0]?.postedAt, null);
  }
});

test('取得日付は日本時間の5:00で区切り、登録済みの投稿No以下の投稿は返さない', () => {
  const html = page(
    1,
    1,
    reply(4, '2026/12/20(日) 05:00'),
    reply(3, '2026/12/20(日) 04:59'),
    reply(2, '2026/12/19(土) 05:00'),
    reply(1, '2026/12/19(土) 04:59'),
  );
  const nos = (range: Parameters<typeof parseRomantic>[2]) =>
    parseRomantic(html, [], range).map(({ internalNo }) => internalNo);
  assert.deepEqual(nos({ targetDate: '2026-12-19' }), ['3', '2']);
  assert.deepEqual(nos({ targetDate: '2026-12-20' }), ['4']);
  assert.deepEqual(nos({ latestSavedNo: '2' }), ['4', '3']);
});

test('最新のページは掲示板URLのまま、それ以外は page/<番号>/ のURLを作る', () => {
  const url = new URL('https://osaka-romantic.com/bbs/');
  assert.equal(romanticPageUrl(url, 0), url.href);
  assert.equal(romanticPageUrl(url, 1), 'https://osaka-romantic.com/bbs/page/2/');
  assert.equal(romanticPageUrl(new URL('https://example.org/bbs?x=1#c'), 1903), 'https://example.org/bbs/page/1904/');
});

/**
 * 1日に postsPerDay 件ずつ投稿され、最新の投稿が 2026-12-20 05:30 の掲示板を作る。
 * 各投稿に店舗が返信し、返信も含めて新しい順に15件ずつ、最新を 1 としてページに分ける。
 */
function fakeBbs(totalPosts: number, postsPerDay: number) {
  const latest = Date.parse('2026-12-19T20:30:00Z');
  const time = (at: number) => {
    const local = new Date(at + 9 * 3_600_000).toISOString();
    const [year, month, day] = local.slice(0, 10).split('-').map(Number);
    return `${year}/${month}/${day}(日) ${local.slice(11, 16)}`;
  };
  const posts = Array.from({ length: totalPosts }, (_, i) => {
    const at = latest - Math.floor(i / postsPerDay) * 86_400_000 - (i % postsPerDay) * 60_000;
    const no = (totalPosts - i) * 2;
    return [storeReply(no + 1, time(at + 30_000)), reply(no, time(at))];
  }).flat();
  const pageCount = Math.ceil(posts.length / 15);
  const pages = Array.from({ length: pageCount }, (_, i) =>
    page(i + 1, pageCount, ...posts.slice(i * 15, i * 15 + 15)),
  );
  const url = new URL('https://osaka-romantic.com/bbs/');
  const requested: number[] = [];
  const access = async (href: string) => {
    const pageNo = href === url.href ? 1 : Number(href.match(/\/page\/(\d+)\/$/)?.[1]);
    requested.push(pageNo);
    return pages[pageNo - 1] ?? page(null, null);
  };
  return { url, access, requested };
}

test('登録済みの投稿Noに届くまで、最新のページから page/<番号>/ を順に遡る', async () => {
  const bbs = fakeBbs(100, 45);
  // 投稿Noは偶数、店舗の返信は奇数で、最新の投稿は 200。
  const pages = await fetchRomantic(bbs.url, bbs.access, { latestSavedNo: '150' });
  assert.deepEqual(bbs.requested, [1, 2, 3, 4]);
  assert.deepEqual(
    pages.flatMap(html => parseRomantic(html, [], { latestSavedNo: '150' })).map(({ internalNo }) => internalNo),
    Array.from({ length: 25 }, (_, i) => String(200 - i * 2)),
  );
  const latest = fakeBbs(100, 45);
  assert.equal((await fetchRomantic(latest.url, latest.access, {})).length, 1);
  assert.deepEqual(latest.requested, [1]);
});

test('登録済みの投稿Noより古い投稿がないまま最後のページに届いたら止める', async () => {
  const bbs = fakeBbs(20, 45);
  const pages = await fetchRomantic(bbs.url, bbs.access, { latestSavedNo: '0' });
  assert.deepEqual(bbs.requested, [1, 2, 3]);
  assert.equal(pages.length, 3);
});

test('取得日付を指定すると、その日の投稿がある連続したページだけを返す', async () => {
  const { url, access, requested } = fakeBbs(1500, 25);
  const range = { targetDate: '2026-12-15' };
  const pages = await fetchRomantic(url, access, range);
  const posts = pages.flatMap(html => parseRomantic(html, [], range));
  assert.equal(posts.length, 25);
  assert.equal(new Set(posts.map(({ internalNo }) => internalNo)).size, 25);
  assert.ok(requested.every(pageNo => pageNo >= 1 && pageNo <= 200));
  // 全ページを順に読まず、二分探索で見つける。
  assert.ok(requested.length < 20, `${requested.length} pages`);
});

test('最古の投稿より前の日付や未来の日付では、投稿のページを返さない', async () => {
  for (const targetDate of ['2026-11-01', '2026-12-21']) {
    const { url, access } = fakeBbs(100, 45);
    assert.deepEqual(await fetchRomantic(url, access, { targetDate }), []);
  }
});

test('ページ送りがない掲示板は1ページだけとみなす', async () => {
  const url = new URL('https://osaka-romantic.com/bbs/');
  const requested: string[] = [];
  const html = page(null, null, reply(2, '2026/12/19(土) 23:16'));
  const pages = await fetchRomantic(url, async href => (requested.push(href), html), { latestSavedNo: '0' });
  assert.deepEqual(requested, [url.href]);
  assert.equal(pages.length, 1);
});

test('最後のページ番号は3桁区切りのページ送りから読み取る', async () => {
  const url = new URL('https://osaka-romantic.com/bbs/');
  const pages: Record<string, string> = {
    [url.href]: page(1, 1904, reply(40, '2026/12/20(日) 21:03')),
    [romanticPageUrl(url, 1)]: page(2, 1904, reply(30, '2026/12/20(日) 20:00')),
  };
  const requested: string[] = [];
  const fetched = await fetchRomantic(url, async href => (requested.push(href), pages[href] ?? page(null, null)), {
    latestSavedNo: '30',
  });
  // 「1,904」を読めないと最新のページだけで止まる。
  assert.deepEqual(requested, [url.href, 'https://osaka-romantic.com/bbs/page/2/']);
  assert.equal(fetched.length, 2);
});
