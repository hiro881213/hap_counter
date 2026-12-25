import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bar440PageUrl, fetchBar440, parseBar440 } from './bar-440.ts';

const bbsUrl = new URL('https://rara.jp/bar440/');

interface Reply {
  no: number;
  time: string;
  author?: string;
}

const userBox = (author: string, time: string, no: number) => `<div class="user-box">
  <div class="user-info"><img src="https://rara.jp/static/image/savefile/sozai/1kb/10.gif" alt="アイコン">
    <div class="user-text">
      <div class="user-name">
        <span style="color:;"><i class="fa-solid fa-user"></i> ${author}</span>
      </div>
      <div class="user-meta">
	    <span style="color:;">
			<i class="fa-solid fa-clock"></i> ${time} <span style="color:#008000;margin-left:15px;">No.${no}</span>  <SCRIPT>JavaScript:newc(1798209505);</SCRIPT>	    </span>
      </div></div></div></div>`;

const message = (body: string) =>
  `<div class="spc"><table><tr><td><span style="color:#800000;" class="mainText">${body}</span><div style="height:10px;"></div></td></tr></table></div>`;

/** 実際の掲示板と同じ形のスレッドと返信を作る。 */
const thread = (
  no: number,
  time: string,
  {
    author = '投稿者',
    title = '無題',
    body = '行きます',
    replies = [],
  }: { author?: string; title?: string; body?: string; replies?: Reply[] } = {},
) => `<article style="width:60%;" summary="記事枠" class="txt layer_pop">
<div style="clear: both;font-size: 13pt;">
<div id="no${no}" class="threadTitle">
<h2><a href="./page${no}">${title}</a></h2> <a href="./page${no}">【返信】</a></div>
${userBox(author, time, no)}
${message(body)}
${replies
  .map(
    reply => `<div class="res_waku" id="${reply.no}"><div class="rwi" id="no${reply.no}">
${userBox(reply.author ?? '440', reply.time, reply.no)}${message('いらっしゃいませ。')}</div></div>`,
  )
  .join('\n')}
</div></article>`;

const page = (...threads: string[]) => `<!DOCTYPE html><html><body><center>${threads.join('')}
<div class="pagination"><span class="current">1</span><a href='link2' class="n">2</a><a href="link2">&gt;&gt;</a></div></body></html>`;

const nosOf = (pages: string[], range: Parameters<typeof parseBar440>[2]) =>
  pages.flatMap(html => parseBar440(html, [], range)).map(({ internalNo }) => internalNo);

test('来店予告を表示順に返し、返信・店舗のお知らせ・除外投稿者を除いて、投稿者名の記号から性別を読み取る', () => {
  const html = page(
    thread(177174, '2026/12/25 23:38', {
      author: 'A &amp; な♀',
      title: '今夜🎄',
      body: '戻ります…<br />\nよろしく<br />\n<br />\nお願いします',
      replies: [
        { no: 177175, time: '2026/12/26 00:08' },
        { no: 177176, time: '2026/12/26 00:10', author: '別の客♂' },
      ],
    }),
    thread(177172, '2026/12/25 21:35', { author: 'めり〰️♂' }),
    thread(177170, '2026/12/25 20:12', { author: '♂♀' }),
    thread(177168, '2026/12/25 19:59', { author: 'ID440' }),
    thread(177126, '2026/12/25 15:12', { author: '440', title: 'クリスマス' }),
    thread(177125, '2026/12/25 15:09', { author: '宣伝の人' }),
  );
  const post = { title: '無題', content: '行きます' };
  assert.deepEqual(parseBar440(html, ['宣伝']), [
    {
      internalNo: '177174',
      authorName: 'A & な♀',
      authorType: 'WOMAN',
      postedAt: new Date('2026-12-25T14:38:00Z'),
      title: '今夜🎄',
      content: '戻ります…\nよろしく\n\nお願いします',
    },
    {
      ...post,
      internalNo: '177172',
      authorName: 'めり〰️♂',
      authorType: 'MAN',
      postedAt: new Date('2026-12-25T12:35:00Z'),
    },
    {
      ...post,
      internalNo: '177170',
      authorName: '♂♀',
      authorType: 'CAPPLE',
      postedAt: new Date('2026-12-25T11:12:00Z'),
    },
    {
      ...post,
      internalNo: '177168',
      authorName: 'ID440',
      authorType: 'OTHER',
      postedAt: new Date('2026-12-25T10:59:00Z'),
    },
  ]);
});

test('投稿No・投稿者名・本文が読めないときは失敗し、存在しない日時は補完しない', () => {
  const reply = { no: 2, time: '2026/12/24 21:05' };
  const html = page(thread(1, '2026/12/24 21:00', { replies: [reply] }));
  for (const [broken, reason] of [
    [html.replace('id="no1"', 'id="x"'), /掲示板内番号/],
    [html.replace('</i> 投稿者', '</i> '), /投稿者名/],
    // 返信の投稿者名と本文を、スレッドのものとして読まない。
    [html.replace('class="user-name"', 'class="other"'), /投稿者名/],
    [html.replace('class="mainText"', 'class="other"'), /本文/],
    ['  ', /HTMLが空/],
  ] as const) {
    assert.throws(() => parseBar440(broken, []), reason);
  }
  for (const time of ['2026/02/30 20:04', '2026/12/19 24:00', '不明']) {
    assert.equal(parseBar440(page(thread(1, time)), [])[0]?.postedAt, null);
  }
});

test('取得日付は日本時間の5:00で区切り、登録済みの投稿No以下の投稿は返さない', () => {
  const html = page(
    thread(4, '2026/12/20 05:00'),
    thread(3, '2026/12/20 04:59'),
    thread(2, '2026/12/19 05:00'),
    thread(1, '2026/12/19 04:59'),
  );
  assert.deepEqual(nosOf([html], { targetDate: '2026-12-19' }), ['3', '2']);
  assert.deepEqual(nosOf([html], { targetDate: '2026-12-20' }), ['4']);
  assert.deepEqual(nosOf([html], { latestSavedNo: '2' }), ['4', '3']);
});

test('最新のページは掲示板URLのまま、古いページは link<番号> のURLにする', () => {
  assert.equal(bar440PageUrl(bbsUrl, 1), 'https://rara.jp/bar440/');
  assert.equal(bar440PageUrl(bbsUrl, 12), 'https://rara.jp/bar440/link12');
  assert.equal(bar440PageUrl(new URL('https://rara.jp/bar440'), 2), 'https://rara.jp/bar440/link2');
});

/** ページを配列で渡した掲示板。最後より後のページには投稿がない。 */
function fakeBbs(pages: string[]) {
  const requested: number[] = [];
  const access = async (href: string) => {
    const pageNo = Number(href.match(/link(\d+)$/)?.[1] ?? 1);
    requested.push(pageNo);
    return pages[pageNo - 1] ?? page();
  };
  return { access, requested };
}

test('古い投稿が返信で上がっていても、登録済みの投稿Noに届くまで遡る', async () => {
  const pages = [
    // 登録済みの 10 に新しい返信が付いて、最新のページに上がっている。
    page(
      thread(10, '2026/12/24 10:00', { replies: [{ no: 40, time: '2026/12/25 20:00' }] }),
      thread(38, '2026/12/25 19:00'),
    ),
    page(thread(30, '2026/12/25 18:00'), thread(26, '2026/12/25 17:00')),
    page(thread(22, '2026/12/25 16:00'), thread(20, '2026/12/25 15:00')),
    page(thread(18, '2026/12/25 14:00')),
  ];
  const bbs = fakeBbs(pages);
  const range = { latestSavedNo: '20' };
  assert.deepEqual(nosOf(await fetchBar440(bbsUrl, bbs.access, range, 0), range), ['38', '30', '26', '22']);
  assert.deepEqual(bbs.requested, [1, 2, 3]);
});

test('範囲の指定がなければ最新のページだけを取得し、登録済みの投稿Noがなければ投稿のないページで止める', async () => {
  const pages = [page(thread(3, '2026/12/25 19:00')), page(thread(2, '2026/12/25 18:00'))];
  const latest = fakeBbs(pages);
  assert.equal((await fetchBar440(bbsUrl, latest.access, {}, 0)).length, 1);
  assert.deepEqual(latest.requested, [1]);

  const all = fakeBbs(pages);
  await fetchBar440(bbsUrl, all.access, { latestSavedNo: '1' }, 0);
  assert.deepEqual(all.requested, [1, 2, 3]);
});

test('取得日付を指定すると、翌日に返信された投稿も含めて、その日の投稿があるページだけを見つける', async () => {
  const start = Date.parse('2026-12-20T05:30:00Z');
  const format = (at: number) => new Date(at).toISOString().slice(0, 16).replaceAll('-', '/').replace('T', ' ');
  for (const postsPerDay of [20, 40, 70]) {
    // 24時間に均等に投稿があり、0:00〜5:30の投稿には、5:30以降の営業日にまとめて返信が付く。
    const step = Math.floor(86_400_000 / postsPerDay);
    const posts = Array.from({ length: postsPerDay * 40 }, (_, i) => {
      const at = start - i * step;
      const timeOfDay = at % 86_400_000;
      const late = timeOfDay < 5.5 * 3_600_000;
      const repliedAt = late ? at - timeOfDay + 8 * 3_600_000 : at;
      return { at, late, repliedAt, no: 1_000_000 - i * 2 };
    });
    const target = posts.filter(({ at }) => new Date(at - 5 * 3_600_000).toISOString().startsWith('2026-12-10'));
    assert.ok(target.some(({ late }) => late));
    // 返信の番号は返信した順に振られる。
    const ordered = posts
      .toSorted((a, b) => b.repliedAt - a.repliedAt || b.no - a.no)
      .map(({ at, late, repliedAt, no }, i) =>
        thread(no, format(at), { replies: late ? [{ no: 9_000_000 - i, time: format(repliedAt) }] : [] }),
      );
    const pages = Array.from({ length: Math.ceil(ordered.length / 7) }, (_, i) =>
      page(...ordered.slice(i * 7, i * 7 + 7)),
    );
    const { access, requested } = fakeBbs(pages);
    const range = { targetDate: '2026-12-10' };
    const fetched = await fetchBar440(bbsUrl, access, range, 0);
    assert.deepEqual(nosOf(fetched, range).sort(), target.map(({ no }) => String(no)).sort());
    assert.ok(fetched.every(html => parseBar440(html, [], range).length));
    assert.ok(requested.length < 40, `${requested.length} pages`);
  }
});

test('取得日付の投稿が店舗のお知らせだけのページは返さない', async () => {
  const pages = [
    page(thread(4, '2026/12/20 12:00'), thread(3, '2026/12/19 20:00')),
    page(thread(2, '2026/12/19 12:00', { author: '440' }), thread(1, '2026/12/18 12:00')),
  ];
  const range = { targetDate: '2026-12-19' };
  assert.deepEqual(await fetchBar440(bbsUrl, fakeBbs(pages).access, range, 0), [pages[0]]);
});

test('未来の日付や、最古の投稿より前の日付では、ページを返さない', async () => {
  const pages = [page(thread(2, '2026/12/20 12:00')), page(thread(1, '2026/12/19 12:00'))];
  for (const targetDate of ['2026-12-21', '2026-11-01']) {
    assert.deepEqual(await fetchBar440(bbsUrl, fakeBbs(pages).access, { targetDate }, 0), []);
  }
});

test('アクセス制限にかからないよう、2ページ目からは間隔を空けて取得する', async () => {
  const requestedAt: number[] = [];
  const access = async () => {
    requestedAt.push(performance.now());
    return requestedAt.length < 3 ? page(thread(3, '2026/12/25 19:00')) : page();
  };
  await fetchBar440(bbsUrl, access, { latestSavedNo: '1' }, 50);
  assert.equal(requestedAt.length, 3);
  assert.ok(requestedAt.every((at, i) => !i || at - requestedAt[i - 1] >= 45));
});
