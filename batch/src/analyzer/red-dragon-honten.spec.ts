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
  assert.deepEqual(parseRedDragonHonten(article, [])[0], {
    internalNo: '9999999999999999',
    authorName: '投稿者',
    authorType: 'OTHER',
    postedAt: null,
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

test('取得日付を指定すると、5:00区切りでその日の全投稿だけを返す', () => {
  const at = (number: number, time: string) =>
    article.replace('9999999999999999', String(number)).replace('</b>', `</b>${clock} ${time}`);
  const html = [
    at(5, '2026/12/17(Thu) 05:00'),
    at(4, '2026/12/17(Thu) 04:59'),
    at(3, '不明'),
    at(2, '2026/12/16(Wed) 05:00'),
    at(1, '2026/12/16(Wed) 04:59'),
  ].join('');
  const numbers = (targetDate?: string) => parseRedDragonHonten(html, [], targetDate).map(post => post.internalNo);
  assert.deepEqual(numbers('2026-12-16'), ['4', '2']);
  assert.deepEqual(numbers('2026-12-10'), []);
  assert.deepEqual(numbers(), ['5']);
});
