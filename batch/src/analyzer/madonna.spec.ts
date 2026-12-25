import assert from 'node:assert/strict';
import { test } from 'node:test';
import { article, articlePager } from './article-bbs-testing.ts';
import { fetchMadonna, parseMadonna } from './madonna.ts';

// ページの探し方や投稿の変換は article-bbs.spec.ts で確認する。
test('来店予告と同じ article.list を使う、#bbs の外のイベント情報を除く', () => {
  const html = `<div class="message"><article class="event_inner"><article class="list got"><div class="list">
    <h3 class="article_title">ビンゴ大会</h3><h4 class="article_txt"></h4></div></article></article></div>
    <section id="bbs"><h2 class="section">ご来店予告</h2>${articlePager(3237)}${article(63241, '2026-12-24 23:51:35')}${articlePager(3237)}</section>`;
  assert.deepEqual(
    parseMadonna(html, []).map(({ internalNo }) => internalNo),
    ['63241'],
  );
});

test('登録された掲示板URLの最新のページを取得する', async () => {
  const requested: string[] = [];
  const access = async (href: string) => (requested.push(href), '');
  await fetchMadonna(new URL('https://madonna-bbs.site/?page=1&month=12'), access, {});
  assert.deepEqual(requested, ['https://madonna-bbs.site/?page=1&month=12']);
});
