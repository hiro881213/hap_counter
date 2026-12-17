import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BbsPost } from '../model/bbs-post.ts';
import { countVisitors } from './visitor-count.ts';

const count = (authorType: BbsPost['authorType'], content: string, { title = '', authorName = '投稿者' } = {}) => {
  const result = countVisitors({ authorType, authorName, title, content });
  return result.count ? [result.count.male, result.count.female] : result.reason;
};

test('同伴者の記載がなければ、投稿者の区分から人数を数える', () => {
  assert.deepEqual(count('MAN', '19時半ごろに伺います。'), [1, 0]);
  assert.deepEqual(count('WOMAN', '少し寄ります☆'), [0, 1]);
  assert.deepEqual(count('CAPPLE', '今日行こうと思います'), [1, 1]);
  assert.deepEqual(count('CAPPLE', '彼女と2人で行きます'), [1, 1]);
  assert.deepEqual(count('MAN', 'いきます！', { title: '今から' }), [1, 0]);
  assert.deepEqual(count('MAN', 'もう少しいます！'), [1, 0]);
  assert.deepEqual(count('WOMAN', '引き続きいてます！'), [0, 1]);
  assert.deepEqual(count('MAN', '短時間になるかもですが、伺います。'), [1, 0]);
  assert.deepEqual(count('MAN', '一人で行きます。大丈夫です'), [1, 0]);
});

test('男女別の人数と連名を数える', () => {
  assert.deepEqual(count('MAN', '今から男2人行きます'), [2, 0]);
  assert.deepEqual(count('MAN', '男性２名、女性一名で伺います'), [2, 1]);
  assert.deepEqual(count('WOMAN', '女性3人と男性1人で行きます'), [1, 3]);
  assert.deepEqual(count('MAN', '男2女1で行きます'), [2, 1]);
  assert.deepEqual(count('CAPPLE', '男女2人で行きます'), [1, 1]);
  assert.equal(count('WOMAN', '男女2人で行きます'), '人数の内訳が不明');
  assert.equal(count('CAPPLE', '行きます', { authorName: 'あきら&さくら&ゆうき' }), '投稿者名の人数が不明');
  assert.equal(count('OTHER', '男1人で行きます'), '人数の内訳が不明');
  assert.equal(count('OTHER', '行きます'), '投稿者の性別が不明');
  assert.deepEqual(count('WOMAN', 'お伺いします', { authorName: 'あややん&ともみん♪' }), [0, 2]);
  assert.deepEqual(count('WOMAN', 'お伺いします', { authorName: 'あややん＆ともみん' }), [0, 2]);
  assert.equal(count('MAN', '行きます', { authorName: 'D&G' }), '投稿者名の人数が不明');
});

test('時刻・年齢・身長などの数字は人数として数えない', () => {
  for (const content of [
    '男19時に行きます',
    '男20代です。行きます',
    '男170cmです。行きます',
    '女2回目です。行きます',
  ]) {
    const [type, expected] = content.startsWith('男') ? (['MAN', [1, 0]] as const) : (['WOMAN', [0, 1]] as const);
    assert.deepEqual(count(type, content), expected, content);
  }
});

test('人数や来店日を確実に読めない投稿は、理由を付けて要確認とする', () => {
  for (const [content, reason] of [
    ['友達つれていきます', '同伴者の可能性'],
    ['ジンくんと一緒に行きます', '同伴者の可能性'],
    ['カップルで行きます', '同伴者の可能性'],
    ['すみません\n行けなくなりました。', '取消・不参加の可能性'],
    ['今日は行けません', '取消・不参加の可能性'],
    ['行こうか迷っています', '来店が未定'],
    ['明日行きます', '別の日の来店の可能性'],
    ['20日に行きます', '別の日の来店の可能性'],
    ['昨日はありがとうございました', '別の日の来店の可能性'],
    ['今、女性いますか', '質問'],
    ['混んでますか？', '質問'],
    ['2人で行きます', '人数の内訳が不明'],
    ['女性2人と行きます', '人数の内訳が不明'],
    ['男性1人と行きます', '人数の内訳が不明'],
    ['数人で行きます', '人数の内訳が不明'],
    ['十人で行きます', '人数の内訳が不明'],
    ['2組で行きます', '人数の内訳が不明'],
    ['楽しいお店だと思います', '来店の記載なし'],
    ['今、空いてます', '来店の記載なし'],
    ['お相手を探しています', '来店の記載なし'],
    ['楽しめると良いですね！', '来店の記載なし'],
    ['', '来店の記載なし'],
  ]) {
    assert.equal(count('MAN', content), reason, content);
  }
});
