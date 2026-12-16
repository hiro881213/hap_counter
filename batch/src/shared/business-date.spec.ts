import assert from 'node:assert/strict';
import { test } from 'node:test';
import { businessDate, isCalendarDate } from './business-date.ts';

test('日本時間の5:00を日付の切り替わりとする', () => {
  assert.equal(businessDate(new Date('2026-12-17T04:59:59+09:00')), '2026-12-16');
  assert.equal(businessDate(new Date('2026-12-17T05:00:00+09:00')), '2026-12-17');
  assert.equal(businessDate(new Date('2027-01-01T00:00:00+09:00')), '2026-12-31');
});

test('実在する YYYY-MM-DD だけを日付として受け付ける', () => {
  assert.equal(isCalendarDate('2028-02-29'), true);
  for (const value of ['2026-02-29', '2026-13-01', '2026-1-1', '2026/12/16', '2026-12-16T00:00', '', null, 20261216]) {
    assert.equal(isCalendarDate(value), false);
  }
});
