import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHideOutTen } from './hide-out-ten.ts';

const post = { nickname: '担当者', title: '題', message: '本文', number: 1 };

test('gender を変換し、16桁の投稿番号を丸めない', () => {
  for (const [gender, expected] of [['男性', 'MAN'], ['女性', 'WOMAN'], ['カップル', 'CAPPLE'], ['不明', 'OTHER']]) {
    const json = JSON.stringify({ posts: [{ ...post, gender }] }).replace('"number":1', '"number":9999999999999999');
    const result = parseHideOutTen(json, []);
    assert.equal(result?.internalNo, '9999999999999999');
    assert.equal(result?.authorType, expected);
    assert.equal(result?.postedAt, null);
  }
});

test('空配列と全件除外では投稿を返さず、不正なレスポンスは失敗する', () => {
  assert.equal(parseHideOutTen('{"posts":[]}', []), undefined);
  assert.equal(parseHideOutTen(JSON.stringify({ posts: [post] }), ['担当']), undefined);
  for (const json of ['{', '{}', '{"posts":[{}]}', JSON.stringify({ posts: [{ ...post, number: -1 }] })]) {
    assert.throws(() => parseHideOutTen(json, []));
  }
});
