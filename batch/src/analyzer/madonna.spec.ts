import assert from 'node:assert/strict';
import { test } from 'node:test';
import { articlePageUrl } from './article-bbs.ts';
import { fetchMadonna, parseMadonna } from './madonna.ts';

const bbsUrl = new URL('https://madonna-bbs.site/?page=1&month=12');

/** 実際の掲示板と同じ形の投稿と店舗の返信を作る。 */
const article = (no: number, time: string, author = '投稿者', gender = '男性', body = '行きます') => `
<article class="list got">
<h3 class="list"></h3>
<div class="list">
<h3 class="list_name">


<img class="bbs_icon" src="img/icon/masculine.png"\u3000alt="男性アイコン">名前: ${author} (${gender})</h3>
<h4 class="list_txt" style="color: #00a0e9">${body}<p class="days">投稿日： ${time} | 記事番号：${no}</p>
</h4>
<button class="reply_button" data-post-id="${no}">返信</button>
<div class="reply" id="reply_form_${no}" style="display:none;"><form><textarea name="message"></textarea></form></div>
<div class="reply">
<h3 class="reply">返信 from スタッフ</h3>
<h4 class="reply">お待ちしております。<p class="days">投稿日： 2026-12-24 23:52:28</p></h4>
</div>
</div>
</article>`;

const page = (last: number | null, ...posts: string[]) => {
  const pager = last
    ? `<ul id="pager"><li><a href="?page=1&month=12" class="current">1</a></li><li>…</li><li><a href="?page=${last}&month=12">${last}</a></li><li><a href="?page=2&month=12">次へ &raquo;</a></li></ul>`
    : '';
  return `<html><body><div class="container">
<div class="message"><article class="event_inner"><article class="list got"><div class="list">
<h3 class="article_title">ビンゴ大会</h3><h4 class="article_txt"></h4></div></article></article></div>
<section id="bbs"><h2 class="section">ご来店予告</h2>${pager}${posts.join('\n')}${pager}</section></div></body></html>`;
};

test('来店予告を表示順に返し、イベント情報・店舗の返信・スタッフ・除外投稿者を除いて、性別と本文の改行を読み取る', () => {
  const html = page(
    3237,
    article(
      63241,
      '2026-12-24 23:51:35',
      'A &amp; B (初)',
      '女性',
      'お伺いします！<br />\nよろしく<br />\n<br />\nお願いします',
    ),
    article(63239, '2026-12-24 23:36:18', 'やまだ'),
    article(63237, '2026-12-24 23:17:20', 'なかよし', 'カップル'),
    article(63235, '2026-12-24 23:00:00', '不明', ''),
    article(63121, '2026-12-24 06:30:49', '店長', 'スタッフ'),
    article(63120, '2026-12-24 06:30:00', 'スタッフA'),
  );
  const post = { title: '', content: '行きます' };
  assert.deepEqual(parseMadonna(html, ['スタッフ']), [
    {
      internalNo: '63241',
      authorName: 'A & B (初)',
      authorType: 'WOMAN',
      postedAt: new Date('2026-12-24T14:51:35Z'),
      title: '',
      content: 'お伺いします！\nよろしく\n\nお願いします',
    },
    {
      ...post,
      internalNo: '63239',
      authorName: 'やまだ',
      authorType: 'MAN',
      postedAt: new Date('2026-12-24T14:36:18Z'),
    },
    {
      ...post,
      internalNo: '63237',
      authorName: 'なかよし',
      authorType: 'CAPPLE',
      postedAt: new Date('2026-12-24T14:17:20Z'),
    },
    {
      ...post,
      internalNo: '63235',
      authorName: '不明',
      authorType: 'OTHER',
      postedAt: new Date('2026-12-24T14:00:00Z'),
    },
  ]);
});

test('投稿No・投稿者名が不正なときは失敗し、存在しない日時は補完しない', () => {
  const html = page(1, article(1, '2026-12-24 21:00:00'));
  for (const [broken, reason] of [
    [html.replace('記事番号：1', '記事番号：x'), /掲示板内番号/],
    [html.replace('名前: 投稿者', '名前: '), /投稿者名/],
    [html.replace('list_name', 'other'), /投稿者名/],
    ['  ', /HTMLが空/],
  ] as const) {
    assert.throws(() => parseMadonna(broken, []), reason);
  }
  for (const value of ['2026-02-30 20:04:00', '2026-12-19 24:00:00', '不明']) {
    assert.equal(parseMadonna(page(1, article(1, value)), [])[0]?.postedAt, null);
  }
});

test('取得日付は日本時間の5:00で区切り、登録済みの投稿No以下の投稿は返さない', () => {
  const html = page(
    1,
    article(4, '2026-12-20 05:00:00'),
    article(3, '2026-12-20 04:59:59'),
    article(2, '2026-12-19 05:00:00'),
    article(1, '2026-12-19 04:59:59'),
  );
  const nos = (range: Parameters<typeof parseMadonna>[2]) =>
    parseMadonna(html, [], range).map(({ internalNo }) => internalNo);
  assert.deepEqual(nos({ targetDate: '2026-12-19' }), ['3', '2']);
  assert.deepEqual(nos({ targetDate: '2026-12-20' }), ['4']);
  assert.deepEqual(nos({ latestSavedNo: '2' }), ['4', '3']);
});

test('登録された掲示板URLの page だけを置き換えて、ページのURLを作る', () => {
  assert.equal(articlePageUrl(bbsUrl, 1), bbsUrl.href);
  assert.equal(articlePageUrl(bbsUrl, 3237), 'https://madonna-bbs.site/?page=3237&month=12');
  assert.equal(articlePageUrl(new URL('https://madonna-bbs.site/'), 1), 'https://madonna-bbs.site/?page=1');
  // 古いページのURLを登録していても、最新のページから取得する。
  assert.equal(articlePageUrl(new URL('https://madonna-bbs.site/?page=5'), 1), 'https://madonna-bbs.site/?page=1');
});

/** 1日に postsPerDay 件ずつ投稿され、最新の投稿が 2026-12-20 05:30 の掲示板を、新しい順に10件ずつのページに分ける。 */
function fakeBbs(totalPosts: number, postsPerDay: number) {
  const latest = Date.parse('2026-12-19T20:30:00Z');
  const posts = Array.from({ length: totalPosts }, (_, i) => {
    const at = latest - Math.floor(i / postsPerDay) * 86_400_000 - (i % postsPerDay) * 60_000;
    const time = new Date(at + 9 * 3_600_000).toISOString().slice(0, 19).replace('T', ' ');
    return article(totalPosts - i, time);
  });
  const pageCount = Math.ceil(totalPosts / 10);
  const requested: number[] = [];
  const access = async (href: string) => {
    const pageNo = Number(new URL(href).searchParams.get('page'));
    requested.push(pageNo);
    return page(pageCount, ...posts.slice((pageNo - 1) * 10, pageNo * 10));
  };
  return { access, requested };
}

test('登録済みの投稿Noに届くまで順に遡り、範囲の指定がなければ最新のページだけを取得する', async () => {
  const bbs = fakeBbs(100, 60);
  const range = { latestSavedNo: '75' };
  const pages = await fetchMadonna(bbsUrl, bbs.access, range);
  assert.deepEqual(bbs.requested, [1, 2, 3]);
  assert.deepEqual(
    pages.flatMap(html => parseMadonna(html, [], range)).map(({ internalNo }) => internalNo),
    Array.from({ length: 25 }, (_, i) => String(100 - i)),
  );
  const latest = fakeBbs(100, 60);
  assert.equal((await fetchMadonna(bbsUrl, latest.access, {})).length, 1);
  assert.deepEqual(latest.requested, [1]);
});

test('登録済みの投稿が削除されていても、それより古い番号が現れたページで止める', async () => {
  const pages = [
    page(9, article(50, '2026-12-20 05:30:00'), article(48, '2026-12-20 05:20:00')),
    page(9, article(46, '2026-12-20 05:10:00'), article(40, '2026-12-20 05:00:00')),
  ];
  const requested: string[] = [];
  const range = { latestSavedNo: '44' };
  const fetched = await fetchMadonna(
    bbsUrl,
    async href => (requested.push(href), pages[requested.length - 1] ?? page(9)),
    range,
  );
  assert.equal(requested.length, 2);
  assert.deepEqual(
    fetched.flatMap(html => parseMadonna(html, [], range)).map(({ internalNo }) => internalNo),
    ['50', '48', '46'],
  );
});

test('登録済みの投稿Noが現れないまま最後のページに届いたら止める', async () => {
  const bbs = fakeBbs(25, 60);
  assert.equal((await fetchMadonna(bbsUrl, bbs.access, { latestSavedNo: '0' })).length, 3);
  assert.deepEqual(bbs.requested, [1, 2, 3]);

  const requested: string[] = [];
  const single = page(null, article(2, '2026-12-19 23:16:00'));
  await fetchMadonna(bbsUrl, async href => (requested.push(href), single), { latestSavedNo: '0' });
  assert.deepEqual(requested, [bbsUrl.href]);
});

test('取得日付を指定すると、その日の投稿がある連続したページだけを二分探索で見つける', async () => {
  // 見当（1日6ページ）と実際の投稿数がずれていても見つける。
  for (const postsPerDay of [25, 60, 95]) {
    const { access, requested } = fakeBbs(3000, postsPerDay);
    const range = { targetDate: '2026-12-10' };
    const pages = await fetchMadonna(bbsUrl, access, range);
    const posts = pages.flatMap(html => parseMadonna(html, [], range));
    assert.equal(new Set(posts.map(({ internalNo }) => internalNo)).size, postsPerDay);
    assert.equal(posts.length, postsPerDay);
    assert.ok(requested.length < 25, `${requested.length} pages`);
  }
});

test('最古の投稿より前の日付や未来の日付では、投稿のページを返さない', async () => {
  for (const targetDate of ['2026-11-01', '2026-12-21']) {
    assert.deepEqual(await fetchMadonna(bbsUrl, fakeBbs(100, 60).access, { targetDate }), []);
  }
});
