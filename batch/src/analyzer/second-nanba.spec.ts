import assert from 'node:assert/strict';
import { test } from 'node:test';
import { article, articlePager } from './article-bbs-testing.ts';
import { fetchSecondNanba, parseSecondNanba } from './second-nanba.ts';

// ページの探し方や投稿の変換は article-bbs.spec.ts で確認する。
test('#bbs の外のイベント情報と、店舗が客の性別を選んで書いた来店のお礼を除く', () => {
  const thanks = '新規男性２名様。ご来店ありがとうございます。';
  const html = `<div class="message"><article class="event_inner"><article class="list got"><div class="list">
    <h3 class="article_title">12月</h3><h4 class="article_txt">イベント</h4></div></article></article></div>
    <section id="bbs"><h2 class="section">ご来店予告</h2>${articlePager(166)}
    ${article(4862, '2026-12-25 23:12:21', 'かいと')}
    ${article(4860, '2026-12-25 22:28:00', 'Second難波スタッフ', 'スタッフ', '12月26日（土）')}
    ${article(4786, '2026-12-19 20:19:54', 'Second難波スタッフ', '男性', thanks)}
    ${article(4784, '2026-12-19 20:16:20', 'れお')}</section>`;
  assert.deepEqual(
    parseSecondNanba(html, ['Second難波スタッフ']).map(({ internalNo }) => internalNo),
    ['4862', '4784'],
  );
});

test('page を付けて取得し、取得日付のページは1日1ページの見当で探す', async () => {
  // 1ページに1日分の投稿が入る掲示板。
  const requested: string[] = [];
  const access = async (href: string) => {
    requested.push(href);
    const pageNo = Number(new URL(href).searchParams.get('page'));
    return `<section id="bbs">${article(100 - pageNo, `2026-12-${26 - pageNo} 20:00:00`)}${articlePager(20)}</section>`;
  };
  const range = { targetDate: '2026-12-22' };
  const pages = await fetchSecondNanba(new URL('https://second-bbs.com/'), access, range);
  assert.deepEqual(
    pages.flatMap(html => parseSecondNanba(html, [], range)).map(({ internalNo }) => internalNo),
    ['96'],
  );
  assert.deepEqual(
    requested,
    [1, 4, 3, 5].map(pageNo => `https://second-bbs.com/?page=${pageNo}`),
  );
});
