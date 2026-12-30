import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readAuthorType } from './author-gender.ts';

const read = (authorName: string) => readAuthorType({ authorName, authorType: 'OTHER' });

test('掲示板の区分がある場合は、投稿者名より優先する', () => {
  assert.equal(readAuthorType({ authorName: 'たける♀', authorType: 'MAN' }), 'MAN');
  assert.equal(readAuthorType({ authorName: 'みか', authorType: 'MAN' }), 'MAN');
});

test('投稿者名に書かれた区分や記号を、名前より優先して読む', () => {
  for (const [name, expected] of [
    ['だいすけ (男性)', 'MAN'],
    ['ゆい（女性）', 'WOMAN'],
    ['あかり (カップル)', 'CAPPLE'],
    ['みか♂', 'MAN'],
    ['♀よっ', 'WOMAN'],
    ['ゆい♀とけん♂', 'CAPPLE'],
    ['女', 'WOMAN'],
  ] as const) {
    assert.equal(read(name), expected, name);
  }
});

test('性別がほぼ決まる下の名前は、ひらがな・カタカナの全体が一致する場合だけ読む', () => {
  for (const [name, expected] of [
    ['たける', 'MAN'],
    ['ジュンペイ', 'MAN'],
    ['ｹﾝ', 'MAN'],
    ['みか', 'WOMAN'],
    ['ミズキ', 'WOMAN'],
    ['みお⸜🍙⸝', 'WOMAN'],
    ['ひなちゃん', 'WOMAN'],
    ['あき', 'OTHER'],
    ['ゆう', 'OTHER'],
    ['みかん', 'OTHER'],
    ['ゆか&けん', 'OTHER'],
    ['ゆき、あゆ', 'OTHER'],
    ['ゆ、か', 'OTHER'],
    ['山田', 'OTHER'],
    ['🍀', 'OTHER'],
  ] as const) {
    assert.equal(read(name), expected, name);
  }
});
