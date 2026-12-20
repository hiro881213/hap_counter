import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isInRange, isNewerNo, japanTime, parseVisitPost } from './post-fields.ts';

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
  assert.equal(parseVisitPost({ ...fields, gender: 'staff_announcement', name: undefined }, []), undefined);
  assert.equal(parseVisitPost(fields, ['山']), undefined);
  assert.throws(() => parseVisitPost({ ...fields, comment: null }, []), /本文/);
  assert.throws(() => parseVisitPost({ ...fields, timestamp: undefined }, []), /番号が不正/);
});

test('取得日付は日本時間の5:00で区切り、投稿Noは登録済みより新しいものだけを範囲に含める', () => {
  const post = (postedAt: string | null, internalNo = '10') => ({
    internalNo,
    postedAt: postedAt === null ? null : new Date(postedAt),
  });
  const targetDate = '2026-12-19';
  assert.equal(isInRange(post('2026-12-19T05:00:00+09:00'), { targetDate }), true);
  assert.equal(isInRange(post('2026-12-20T04:59:59+09:00'), { targetDate }), true);
  assert.equal(isInRange(post('2026-12-19T04:59:59+09:00'), { targetDate }), false);
  assert.equal(isInRange(post('2026-12-20T05:00:00+09:00'), { targetDate }), false);
  assert.equal(isInRange(post(null), { targetDate }), false);
  assert.equal(isInRange(post(null), {}), true);
  assert.equal(isInRange(post(null, '10'), { latestSavedNo: '9' }), true);
  assert.equal(isInRange(post(null, '10'), { latestSavedNo: '10' }), false);
});

test('日本時間の日時をUTCに直し、存在しない日時は null にする', () => {
  assert.deepEqual(japanTime('2026', '1', '1', '0', '05'), new Date('2025-12-31T15:05:00Z'));
  assert.deepEqual(japanTime('2024', '02', '29', '23', '59', '59'), new Date('2024-02-29T14:59:59Z'));
  const invalid: Parameters<typeof japanTime>[] = [
    ['2026', '02', '29', '00', '00'],
    ['2026', '13', '01', '00', '00'],
    ['2026', '12', '19', '24', '00'],
    ['2026', '12', '19', '23', '60'],
    ['2026', '12', '19', '23', '59', '60'],
  ];
  for (const args of invalid) {
    assert.equal(japanTime(...args), null, args.join(' '));
  }
});
