import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHideOutTen } from './hide-out-ten.ts';

const post = { nickname: '担当者', title: '題', message: '本文', number: 1 };
const parse = (fields: object) => parseHideOutTen(JSON.stringify({ posts: [{ ...post, ...fields }] }), []);

test('gender だけで投稿者タイプを判定する', () => {
  for (const [gender, expected] of [
    ['男性', 'MAN'],
    ['女性', 'WOMAN'],
    ['カップル', 'CAPPLE'],
    ['不明', 'OTHER'],
    [undefined, 'OTHER'],
  ]) {
    assert.equal(parse({ gender, authorType: '女性' })?.authorType, expected);
  }
});

test('16桁の数値を丸めず、文字列の投稿番号も桁数と形式を検証する', () => {
  const json = '{"posts":[{"nickname":"担当者","title":"題","message":"本文","number":9999999999999999}]}';
  assert.equal(parseHideOutTen(json, [])?.internalNo, '9999999999999999');
  assert.equal(parse({ number: '0' })?.internalNo, '0');
  for (const number of [-1, 1.5, null, 'No.123', '10000000000000000']) {
    assert.throws(() => parse({ number }), /掲示板内番号/);
  }
});

test('日時の時差とミリ秒を保持し、欠落・不明の場合は null にする', () => {
  assert.deepEqual(parse({ createdAt: '2026-12-14T07:00:00.437+09:00' })?.postedAt, new Date('2026-12-13T22:00:00.437Z'));
  for (const createdAt of [undefined, null, '不明']) assert.equal(parse({ createdAt })?.postedAt, null);
});

test('空配列と全件除外では投稿を返さない', () => {
  assert.equal(parseHideOutTen('{"posts":[]}', []), undefined);
  assert.equal(parseHideOutTen(JSON.stringify({ posts: [post, { nickname: '副店長' }] }), ['担当', '店長']), undefined);
});

test('不正なレスポンスや必須項目の欠落はエラーにする', () => {
  assert.throws(() => parseHideOutTen('{', []), SyntaxError);
  assert.throws(() => parseHideOutTen('{}', []), /posts/);
  assert.throws(() => parse({ nickname: '　' }), /投稿者名/);
  assert.throws(() => parse({ title: null }), /タイトル/);
  assert.throws(() => parse({ message: undefined }), /本文/);
});
