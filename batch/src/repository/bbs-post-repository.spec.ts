import assert from 'node:assert/strict';
import { test } from 'node:test';
import { truncateToLength } from './bbs-post-repository.ts';

test('上限以内の値はそのまま、上限を超える値は上限の文字数で切り詰める', () => {
  assert.equal(truncateToLength('あ'.repeat(300), 300), 'あ'.repeat(300));
  assert.equal(truncateToLength('あ'.repeat(304), 300), 'あ'.repeat(300));
});

test('絵文字は1文字として数え、途中で分割しない', () => {
  // JavaScript の length では 2 と数える絵文字も、PostgreSQL の VARCHAR では1文字になる。
  assert.equal(truncateToLength('👓'.repeat(3), 3), '👓'.repeat(3));
  assert.equal(truncateToLength('a👓b👓', 3), 'a👓b');
});
