import assert from 'node:assert/strict';
import { test } from 'node:test';
import { article, articlePager } from './article-bbs-testing.ts';
import { fetchGently, parseGently } from './gently.ts';

// ページの探し方や投稿の変換は article-bbs.spec.ts で確認する。
test('#bbs の中にあるイベント情報と、スタッフの営業案内・来店のお礼を除く', () => {
  const html = `<section id="bbs"><h2 class="section">BBS</h2>
    <div class="message"><article class="message_inner"><article class="event_inner"><article class="event_list got">
    <div class="list"><h3 class="article_title">年越しイベント開催</h3><h4 class="article_txt">お待ちしております</h4></div>
    </article></article></article></div>
    ${article(24123, '2026-12-25 23:53:31', 'スタッフ', 'スタッフ', '１２月２６日（土）')}
    ${article(24121, '2026-12-25 21:36:22', 'しんしん')}
    ${article(24118, '2026-12-25 21:12:27', 'スタッフ', 'スタッフ', '単独男性様、御来店有難う御座います。')}
    ${articlePager(1234)}</section>`;
  assert.deepEqual(
    parseGently(html, []).map(({ internalNo }) => internalNo),
    ['24121'],
  );
});

test('page を付けて取得し、取得日付のページは1日2ページの見当で探す', async () => {
  // 1ページに1日の半分ずつ投稿が入る掲示板。
  const requested: string[] = [];
  const access = async (href: string) => {
    requested.push(href);
    const pageNo = Number(new URL(href).searchParams.get('page'));
    const day = 25 - Math.floor((pageNo - 1) / 2);
    const post = article(100 - pageNo, `2026-12-${day} ${pageNo % 2 ? '20' : '10'}:00:00`);
    return `<section id="bbs">${post}${articlePager(20)}</section>`;
  };
  const range = { targetDate: '2026-12-22' };
  const pages = await fetchGently(new URL('https://nasty-osaka.com/bbs'), access, range);
  assert.deepEqual(
    pages.flatMap(html => parseGently(html, [], range)).map(({ internalNo }) => internalNo),
    ['93', '92'],
  );
  assert.deepEqual(
    requested,
    [1, 7, 6, 8, 9].map(pageNo => `https://nasty-osaka.com/bbs?page=${pageNo}`),
  );
});
