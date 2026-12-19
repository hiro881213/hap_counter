import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isNewerNo, parseVisitPost } from './post-fields.ts';

test('16桁の投稿Noも、数値の精度を落とさずに新旧を比べる', () => {
  assert.equal(isNewerNo('9007199254740993', '9007199254740992'), true);
  assert.equal(isNewerNo('9007199254740992', '9007199254740992'), false);
  assert.equal(isNewerNo('99', '100'), false);
});

test('来店予告掲示板の投稿は、店舗のお知らせと除外投稿者を除いて変換する', () => {
  const fields = { name: '山田', gender: 'couple', comment: '行きます', timestamp: '2026-12-19T04:37:13.064Z' };
  assert.deepEqual(parseVisitPost(fields, []), {
    internalNo: String(Date.parse(fields.timestamp)),
    authorName: '山田',
    authorType: 'CAPPLE',
    postedAt: new Date(fields.timestamp),
    title: '',
    content: '行きます',
  });
  assert.equal(parseVisitPost({ ...fields, gender: 'staff', name: undefined }, []), undefined);
  assert.equal(parseVisitPost(fields, ['山']), undefined);
  assert.throws(() => parseVisitPost({ ...fields, comment: null }, []), /本文/);
  assert.throws(() => parseVisitPost({ ...fields, timestamp: undefined }, []), /番号が不正/);
});
