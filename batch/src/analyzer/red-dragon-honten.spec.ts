import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseRedDragonHonten } from './red-dragon-honten.ts';

const article = `<div class="art">
  <div class="art-info"><b> 投稿者 </b><span class="num">No. 9999999999999999</span></div>
  <div><strong>対象外</strong><p><span style="color:red">対象外</span></p></div>
  <strong>予定 &amp; 時間</strong>
  <p><span style="background-color:red">対象外</span>
     <span style="font-size:14px; COLOR : #abc">夕方<br>行きます</span></p>
</div>`;

test('直下のタイトル・本文を抽出し、16桁の番号と本文の改行を保持する', () => {
  assert.deepEqual(parseRedDragonHonten(article, []), {
    internalNo: '9999999999999999',
    authorName: '投稿者',
    title: '予定 & 時間',
    content: '夕方\n行きます',
  });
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
