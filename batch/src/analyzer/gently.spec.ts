import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchGently, parseGently } from './gently.ts';

const bbsUrl = new URL('https://nasty-osaka.com/bbs');

/** 実際の掲示板と同じ形の投稿を作る。 */
const article = (no: number, time: string, author = '投稿者', gender = '男性', body = '伺います。', replies = '') => `
<article class="list got">
<h3 class="list"></h3>
<div class="list">
<h3 class="list_name">


<img class="bbs_icon" src="img/icon/masculine.png"\u3000alt="男性アイコン">名前: ${author} (${gender})</h3>
<h4 class="list_txt">${body}<p class="days">投稿日： ${time} | 記事番号：${no}</p>
</h4>
<button class="reply_button" data-post-id="${no}">返信</button>
<div class="reply" id="reply_form_${no}" style="display:none;"><form><textarea name="message"></textarea></form></div>
${replies}
</div>
</article>`;

const reply = (author: string, body: string) => `<div class="reply">
<h3 class="reply">返信 from ${author}</h3>
<h4 class="reply">${body}<p class="days">投稿日： 2026-12-25 21:38:44</p></h4>
</div>`;

/** MADONNA と違い、イベント情報も掲示板と同じ `#bbs` の中に入っている。 */
const page = (last: number, ...posts: string[]) => `<html><body><section id="bbs"><h2 class="section">BBS</h2>
<div class="message"><article class="message_inner"><article class="event_inner"><article class="event_list got">
<div class="list"><h3 class="article_title">年越しイベント開催</h3><h4 class="article_txt">ご来店お待ちしております</h4></div>
</article></article></article></div>
${posts.join('\n')}
<ul id="pager" class="clearfix"><li><a href="?page=1&month=12" class="current">1</a></li><li>…</li><li><a href="?page=${last}&month=12">${last}</a></li><li><a href="?page=2&month=12">次へ &raquo;</a></li></ul>
</section></body></html>`;

// ページの探し方や不正な値の扱いなど、同じ仕組みの掲示板に共通の処理は madonna.spec.ts で確認する。
test('来店予告だけを返し、#bbs の中のイベント情報・スタッフの投稿・投稿への返信を除く', () => {
  const html = page(
    1234,
    article(24123, '2026-12-25 23:53:31', 'スタッフ', 'スタッフ', '１２月２６日（土）'),
    article(
      24121,
      '2026-12-25 21:36:22',
      'しんしん',
      '男性',
      'こんばんは<br />\n今日伺います',
      reply('スタッフ', 'お待ちしております。') + reply('しんしん', '遅れます'),
    ),
    article(24118, '2026-12-25 21:12:27', 'スタッフ', 'スタッフ', '単独男性様、御来店有難う御座います。'),
    article(24110, '2026-12-25 16:47:38', 'F♀', '女性'),
    article(24109, '2026-12-25 16:16:29', 'ふたり', 'カップル'),
    article(24108, '2026-12-25 16:00:00', '宣伝'),
  );
  const post = { title: '', content: '伺います。' };
  assert.deepEqual(parseGently(html, ['宣伝']), [
    {
      ...post,
      internalNo: '24121',
      authorName: 'しんしん',
      authorType: 'MAN',
      postedAt: new Date('2026-12-25T12:36:22Z'),
      content: 'こんばんは\n今日伺います',
    },
    {
      ...post,
      internalNo: '24110',
      authorName: 'F♀',
      authorType: 'WOMAN',
      postedAt: new Date('2026-12-25T07:47:38Z'),
    },
    {
      ...post,
      internalNo: '24109',
      authorName: 'ふたり',
      authorType: 'CAPPLE',
      postedAt: new Date('2026-12-25T07:16:29Z'),
    },
  ]);
});

test('取得日付は日本時間の5:00で区切る', () => {
  const html = page(1, article(2, '2026-12-25 05:00:00'), article(1, '2026-12-25 04:59:59'));
  const nos = (targetDate: string) => parseGently(html, [], { targetDate }).map(({ internalNo }) => internalNo);
  assert.deepEqual(nos('2026-12-25'), ['2']);
  assert.deepEqual(nos('2026-12-24'), ['1']);
});

test('page を付けて取得し、取得日付のページは1日2ページの見当で探す', async () => {
  // 1ページに1日の半分ずつ投稿が入る掲示板。
  const requested: string[] = [];
  const access = async (href: string) => {
    requested.push(href);
    const pageNo = Number(new URL(href).searchParams.get('page'));
    const day = 25 - Math.floor((pageNo - 1) / 2);
    return page(20, article(100 - pageNo, `2026-12-${day} ${pageNo % 2 ? '20' : '10'}:00:00`));
  };
  const range = { targetDate: '2026-12-22' };
  const pages = await fetchGently(bbsUrl, access, range);
  assert.deepEqual(
    pages.flatMap(html => parseGently(html, [], range)).map(({ internalNo }) => internalNo),
    ['93', '92'],
  );
  assert.deepEqual(
    requested,
    [1, 7, 6, 8, 9].map(pageNo => `https://nasty-osaka.com/bbs?page=${pageNo}`),
  );
});
