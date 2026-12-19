import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchRedDragonHonten, parseRedDragonHonten, redDragonHontenPageUrl } from './red-dragon-honten.ts';

const article = `<div class="art">
  <div class="art-info"><b> 投稿者 </b><span class="num">No. 9999999999999999</span></div>
  <div><strong>対象外</strong><p><span style="color:red">対象外</span></p></div>
  <strong>予定 &amp; 時間</strong>
  <p><span style="background-color:red">対象外</span>
     <span style="font-size:14px; COLOR : #abc">夕方<br>行きます</span></p>
</div>`;

test('直下のタイトル・本文を抽出し、16桁の番号と本文の改行を保持する', () => {
  assert.deepEqual(parseRedDragonHonten(article, []), [
    {
      internalNo: '9999999999999999',
      authorName: '投稿者',
      authorType: 'OTHER',
      postedAt: null,
      title: '予定 & 時間',
      content: '夕方\n行きます',
    },
  ]);
});

test('投稿者名・番号・タイトル・本文が不正なときは別の要素で代用しない', () => {
  for (const [html, reason] of [
    [article.replace('投稿者', '　'), /投稿者名/],
    [article.replace('No. ', '-'), /掲示板内番号/],
    [article.replace('No. ', '1'), /掲示板内番号/],
    [article.replace('<strong>予定 &amp; 時間</strong>', ''), /タイトル/],
    [article.replace('COLOR : #abc', 'background-color:#abc'), /本文/],
  ] as const) {
    assert.throws(() => parseRedDragonHonten(html, []), reason);
  }
});

const clock = '<img src="./cmn/time.png" alt="time.png" class="icon">';

test('時計アイコン直後の投稿日時だけを日本時間で読み取る', () => {
  const html = article.replace('</b>', '</b>2026/01/01 00:00 ' + clock + ' 2026/12/13(Sun) 20:04');
  assert.deepEqual(parseRedDragonHonten(html, [])[0]?.postedAt, new Date('2026-12-13T11:04:00Z'));
  for (const value of ['2026/02/30(Mon) 20:04', '2026/12/13(Sun) 24:00', '2026/12/13(Sun) 20:60', '不明']) {
    assert.equal(parseRedDragonHonten(html.replace('2026/12/13(Sun) 20:04', value), [])[0]?.postedAt, null);
  }
});

test('うるう日の深夜の投稿を秒まで保持し、時計画像がなければ日時を補完しない', () => {
  const html = article.replace('</b>', '</b>' + clock + ' 2024/2/29(Thu) 0:05:09');
  assert.deepEqual(parseRedDragonHonten(html, [])[0]?.postedAt, new Date('2024-02-28T15:05:09Z'));
  assert.equal(parseRedDragonHonten(html.replace(clock, ''), [])[0]?.postedAt, null);
});

test('投稿内のp配下の顔画像で判定し、投稿者名や他の画像は無視する', () => {
  const html = article.replace('</b>', '</b>【男性】<img src="./cmn/face/otoko.gif">');
  assert.equal(parseRedDragonHonten(html, [])[0]?.authorType, 'OTHER');
  for (const [file, type] of [
    ['capple.gif', 'CAPPLE'],
    ['otoko.gif', 'MAN'],
    ['onana.gif', 'WOMAN'],
    ['other.gif', 'OTHER'],
  ]) {
    const post = html.replace('</strong>\n  <p>', `</strong><p><img src="./cmn/face/${file}">`);
    assert.equal(parseRedDragonHonten(post, [])[0]?.authorType, type);
  }
});

/** 実際の掲示板と同じく、本文の後に投稿者・日時・番号が並ぶ投稿を作る。 */
const post = (no: number, time: string, author = '投稿者') => `<div class="art">
<strong>無題</strong>
  <p><img src="./cmn/face/onana.gif" class="image"> <span style="color:#800000">いきます</span><br class="clear"></p>
<div class="art-info">
  <img src="./cmn/user.png" class="icon"> <b>${author}</b> ${clock} ${time}  <span class="num">No.${no}</span>
</div></div>`;
const page = (...posts: string[]) => `<html><body>${posts.join('\n')}</body></html>`;

test('ページ内の全投稿を表示順に返し、除外投稿者を除く', () => {
  const html = page(
    post(3, '2026/12/20(Sun) 01:45', '大阪 RED DRAGON'),
    post(2, '2026/12/20(Sun) 01:40'),
    post(1, '2026/12/20(Sun) 01:30'),
  );
  const posts = parseRedDragonHonten(html, ['RED DRAGON']);
  assert.deepEqual(
    posts.map(({ internalNo, authorType, postedAt }) => [internalNo, authorType, postedAt]),
    [
      ['2', 'WOMAN', new Date('2026-12-19T16:40:00Z')],
      ['1', 'WOMAN', new Date('2026-12-19T16:30:00Z')],
    ],
  );
});

test('取得日付は日本時間の5:00で区切り、登録済みの投稿No以下の投稿は返さない', () => {
  const html = page(
    post(4, '2026/12/20(Sun) 05:00:00'),
    post(3, '2026/12/20(Sun) 04:59:59'),
    post(2, '2026/12/19(Sat) 05:00'),
    post(1, '2026/12/19(Sat) 04:59:59'),
  );
  const nos = (range: Parameters<typeof parseRedDragonHonten>[2]) =>
    parseRedDragonHonten(html, [], range).map(({ internalNo }) => internalNo);
  assert.deepEqual(nos({ targetDate: '2026-12-19' }), ['3', '2']);
  assert.deepEqual(nos({ targetDate: '2026-12-20' }), ['4']);
  assert.deepEqual(nos({ latestSavedNo: '2' }), ['4', '3']);
});

test('最新のページは掲示板URLのまま、それ以降は10件ずつの位置をpgに指定する', () => {
  const url = new URL('https://example.org/bbs/keiji.cgi');
  assert.equal(redDragonHontenPageUrl(url, 0), url.href);
  assert.equal(redDragonHontenPageUrl(url, 3), 'https://example.org/bbs/keiji.cgi?pg=30&bbs=0');
});

/** 1日に postsPerDay 件ずつ、最新の投稿が 2026-12-20 05:30 の掲示板を作る。 */
function fakeBbs(totalPosts: number, postsPerDay: number) {
  const latest = Date.parse('2026-12-19T20:30:00Z');
  const pages: string[] = [];
  for (let offset = 0; offset < totalPosts; offset += 10) {
    const posts: string[] = [];
    for (let i = offset; i < Math.min(offset + 10, totalPosts); i++) {
      const local = new Date(
        latest - Math.floor(i / postsPerDay) * 86_400_000 - (i % postsPerDay) * 60_000 + 9 * 3_600_000,
      );
      const time = local.toISOString().slice(0, 16).replace('T', ' ').replaceAll('-', '/');
      posts.push(post(totalPosts - i, time));
    }
    pages.push(page(...posts));
  }
  const url = new URL('https://example.org/bbs/keiji.cgi');
  const requested: number[] = [];
  const access = async (href: string) => {
    const offset = Number(new URL(href).searchParams.get('pg') ?? 0);
    requested.push(offset / 10);
    return pages[offset / 10] ?? page();
  };
  return { url, access, requested };
}

test('取得日付を指定すると、その日の投稿がある連続したページだけを返す', async () => {
  const { url, access, requested } = fakeBbs(1000, 45);
  const pages = await fetchRedDragonHonten(url, access, { targetDate: '2026-12-15' });
  const posts = pages.flatMap(html => parseRedDragonHonten(html, [], { targetDate: '2026-12-15' }));
  assert.equal(posts.length, 45);
  assert.equal(new Set(posts.map(({ internalNo }) => internalNo)).size, 45);
  // 全ページを順に読まず、二分探索で見つける。
  assert.ok(requested.length < 20, `${requested.length} pages`);
});

test('最古の投稿より前の日付や未来の日付では、投稿のページを返さない', async () => {
  for (const targetDate of ['2026-11-01', '2026-12-21']) {
    const { url, access } = fakeBbs(100, 45);
    assert.deepEqual(await fetchRedDragonHonten(url, access, { targetDate }), []);
  }
});

test('登録済みの投稿Noに届くまでページを遡り、最新のページだけの場合はURLのまま取得する', async () => {
  const bbs = fakeBbs(100, 45);
  const pages = await fetchRedDragonHonten(bbs.url, bbs.access, { latestSavedNo: '75' });
  assert.deepEqual(bbs.requested, [0, 1, 2]);
  assert.deepEqual(
    pages.flatMap(html => parseRedDragonHonten(html, [], { latestSavedNo: '75' })).map(({ internalNo }) => internalNo),
    Array.from({ length: 25 }, (_, i) => String(100 - i)),
  );
  const latest = fakeBbs(100, 45);
  assert.equal((await fetchRedDragonHonten(latest.url, latest.access, {})).length, 1);
  assert.deepEqual(latest.requested, [0]);
});

test('登録済みの投稿Noより古い投稿がないまま最後のページに届いたら止める', async () => {
  const bbs = fakeBbs(25, 45);
  const pages = await fetchRedDragonHonten(bbs.url, bbs.access, { latestSavedNo: '0' });
  assert.deepEqual(bbs.requested, [0, 1, 2, 3]);
  assert.equal(pages.length, 4);
});
