import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BbsPost } from '../model/bbs-post.ts';
import { countVisitors } from './visitor-count.ts';

const count = (authorType: BbsPost['authorType'], content: string, { title = '', authorName = '投稿者' } = {}) => {
  const result = countVisitors({ authorType, authorName, title, content });
  if (!result.count) return result.reason;
  const { male, female, unknown } = result.count;
  return unknown ? [male, female, unknown] : [male, female];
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
  assert.deepEqual(count('OTHER', 'はじめまして。女性一人で今夜行きます'), [0, 1]);
  assert.deepEqual(count('OTHER', '男性一人でも来店可能でしたらお邪魔したいです'), [1, 0]);
  assert.equal(count('OTHER', '男1人います。行きます'), '人数の内訳が不明');
  assert.deepEqual(count('WOMAN', 'お伺いします', { authorName: 'あややん&ともみん♪' }), [0, 2]);
  assert.deepEqual(count('WOMAN', 'お伺いします', { authorName: 'あややん＆ともみん' }), [0, 2]);
  assert.equal(count('MAN', '行きます', { authorName: 'D&G' }), '投稿者名の人数が不明');
  assert.deepEqual(count('CAPPLE', '行きます', { authorName: 'よひ＆M' }), [1, 1]);
  assert.deepEqual(count('WOMAN', '2名でちょっと行きます！！', { authorName: 'M&A' }), [0, 2]);
  assert.deepEqual(count('WOMAN', '2人で行きます'), [0, 2]);
  assert.deepEqual(count('MAN', '2人で行きます'), [2, 0]);
  assert.deepEqual(count('MAN', 'これから2人行きます！'), [2, 0]);
  assert.deepEqual(count('OTHER', '今から二人で行きます！'), [0, 0, 2]);
  assert.deepEqual(count('OTHER', 'これからいきます', { authorName: 'ゆき、あゆ、おおくぼ' }), [0, 0, 3]);
  assert.deepEqual(count('OTHER', 'これからいきます', { authorName: 'ュ、' }), [0, 0, 1]);
});

test('「カップルで」とある投稿は、投稿者の区分にかかわらず男女1人ずつとする', () => {
  assert.deepEqual(count('MAN', '21:00前にカップルでいきます。2人とも初めてです！'), [1, 1]);
  assert.deepEqual(count('OTHER', '夜にカップルで行きます！'), [1, 1]);
  assert.deepEqual(count('OTHER', '伺います', { authorName: 'あかり (カップル)' }), [1, 1]);
  assert.equal(count('MAN', 'カップルが多いので行きます'), '同伴者の可能性');
});

test('性別が分からない投稿者は、投稿者名の記載から読み取り、なければ性別不明として数える', () => {
  assert.deepEqual(count('OTHER', '伺います'), [0, 0, 1]);
  assert.deepEqual(count('OTHER', '伺います', { authorName: 'あややん&ともみん' }), [0, 0, 2]);
  assert.deepEqual(count('OTHER', '伺います', { authorName: 'だいすけ (男性)' }), [1, 0]);
  assert.deepEqual(count('OTHER', '伺います', { authorName: 'おかむら♂' }), [1, 0]);
  assert.deepEqual(count('OTHER', '伺います', { authorName: 'ゆい（女性）' }), [0, 1]);
  assert.deepEqual(count('OTHER', '伺います', { authorName: 'ゆい♀とけん♂' }), [1, 1]);
  // 掲示板の区分がある場合は、そちらを優先する。
  assert.deepEqual(count('WOMAN', '伺います', { authorName: 'ゆい♂' }), [0, 1]);
  assert.equal(count('OTHER', '伺います', { authorName: 'D&G' }), '投稿者名の人数が不明');
});

test('「行けたら」や、来る時間・今年最後の来店だけの短い投稿も来店として数える', () => {
  for (const content of [
    'いけたら！',
    '行けたら行きます',
    '昼と夜はちょっと行くかも',
    '元気だったら夜の部行こうかな',
    '19時ごろ',
    '22時50分頃',
    '年内さいご！20:30頃',
    '初昼',
    'もしかしたら夜',
    '夜の部、21時半から',
    '納めます',
    '朝活納め✨ 今年もありがとうございました',
    '年末のご挨拶に伺います',
    '初めてです！一緒に楽しみましょう',
    '間に合えば顔出します',
    '行ってみます！',
    '仕事帰りに伺います',
    '昼いけなかったので今から伺います',
    '遅がけ行けたら行きたいです！',
    '前回楽しかったのでまたお邪魔しようと思います',
    '年末最後、昼これから寄ります',
    '本年は皆様ありがとうございました',
    '10日ぶりに行きます',
    'みんなで年越し出来るの楽しみにお伺いします',
    '帰宅達成したので納めに参ります',
  ]) {
    assert.deepEqual(count('WOMAN', content), [0, 1], content);
  }
});

test('来店の言葉がない短い投稿も、来店の予告として数える', () => {
  for (const content of [
    'これから',
    '昼イチ！',
    '久々に',
    '鍋食べたい',
    'パーティー大好き！！',
    'イキマス',
    '🥃',
    '着地',
  ]) {
    assert.deepEqual(count('MAN', content), [1, 0], content);
  }
  const story = '今日の献立の話です。';
  assert.deepEqual(count('MAN', story.repeat(6)), [1, 0]);
  assert.equal(count('MAN', `${story.repeat(6)}。`), '来店の記載なし');
  assert.deepEqual(count('MAN', `${story.repeat(6)}今から伺います`), [1, 0]);
});

test('質問のある投稿は、投稿者自身の来店の記載がある場合だけ数える', () => {
  for (const content of [
    '今から伺っても良いでしょうか？',
    '初めての来店予定です。身分証はこれで問題ありませんか？',
    '19時頃に1名入店可能でしょうか？',
    '仕事納め後行くかも？',
  ]) {
    assert.deepEqual(count('MAN', content), [1, 0], content);
  }
  for (const content of [
    '今、女性いますか',
    '混んでますか？',
    '誰か来ますか',
    '夜？',
    '初めてですが、料金はいくらですか？',
  ]) {
    assert.equal(count('MAN', content), '質問', content);
  }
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
    ['みんなで行きます', '同伴者の可能性'],
    ['男性と一緒に行きます', '同伴者の可能性'],
    ['すみません\n行けなくなりました。', '取消・不参加の可能性'],
    ['今日は行けません', '取消・不参加の可能性'],
    ['行こうか迷っています', '来店が未定'],
    ['今日は帰ります', '取消・不参加の可能性'],
    ['伺う予定が、行けなかったのです', '取消・不参加の可能性'],
    ['多忙で来れなくなってしまいました', '取消・不参加の可能性'],
    ['すみません。リスケでおねがいします', '取消・不参加の可能性'],
    ['今日ごめん', '取消・不参加の可能性'],
    ['後日伺います', '別の日の来店の可能性'],
    ['また次の縄の日辺りに改めます', '別の日の来店の可能性'],
    ['ありがとうございました！来年もよろしくお願いします', '別の日の来店の可能性'],
    ['行けたらよかったのに', '取消・不参加の可能性'],
    ['行けないかも', '取消・不参加の可能性'],
    ['行けそうにないです', '取消・不参加の可能性'],
    ['行けそうもない', '取消・不参加の可能性'],
    ['土日行きます', '別の日の来店の可能性'],
    ['月に2日ほど行きます', '別の日の来店の可能性'],
    ['先週の金曜に行きました', '別の日の来店の可能性'],
    ['毎週土曜に行きます', '別の日の来店の可能性'],
    ['来年行きます', '別の日の来店の可能性'],
    ['先週は楽しかったです', '別の日の来店の可能性'],
    ['夜は混んでました', '来店の記載なし'],
    ['夜は暇そう', '来店の記載なし'],
    ['夜は女性少なめ', '来店の記載なし'],
    ['昼はいません', '来店の記載なし'],
    ['明日行きます', '別の日の来店の可能性'],
    ['20日に行きます', '別の日の来店の可能性'],
    ['昨日はありがとうございました', '別の日の来店の可能性'],
    ['今、女性いますか', '質問'],
    ['混んでますか？', '質問'],
    ['3人で行きます', '人数の内訳が不明'],
    ['女性2人と行きます', '人数の内訳が不明'],
    ['男性1人と行きます', '人数の内訳が不明'],
    ['数人で行きます', '人数の内訳が不明'],
    ['十人で行きます', '人数の内訳が不明'],
    ['2組で行きます', '人数の内訳が不明'],
    ['今、空いてます', '来店の記載なし'],
    ['', '来店の記載なし'],
  ]) {
    assert.equal(count('MAN', content), reason, content);
  }
});
