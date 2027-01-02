import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, businessDate, businessDateRange, isCalendarDate, matchedDate } from './business-date.ts';

test('日本時間の5:00を日付の切り替わりとする', () => {
  assert.equal(businessDate(new Date('2026-12-17T04:59:59+09:00')), '2026-12-16');
  assert.equal(businessDate(new Date('2026-12-17T05:00:00+09:00')), '2026-12-17');
  assert.equal(businessDate(new Date('2027-01-01T00:00:00+09:00')), '2026-12-31');
});

test('日付の範囲は5:00ちょうどを含み、直前と翌日の5:00を含まない', () => {
  const { start, end } = businessDateRange('2026-12-16');
  assert.equal(start.getTime(), Date.parse('2026-12-16T05:00:00+09:00'));
  assert.equal(end.getTime(), Date.parse('2026-12-17T05:00:00+09:00'));
  const dates = [start.getTime() - 1, start.getTime(), end.getTime() - 1, end.getTime()];
  assert.deepEqual(
    dates.map(time => businessDate(new Date(time))),
    ['2026-12-15', '2026-12-16', '2026-12-16', '2026-12-17'],
  );
});

test('実在する YYYY-MM-DD だけを日付として受け付ける', () => {
  assert.equal(isCalendarDate('2028-02-29'), true);
  for (const value of ['2026-02-29', '2026-13-01', '2026-1-1', '2026/12/16', '2026-12-16T00:00', '', null, 20261216]) {
    assert.equal(isCalendarDate(value), false);
  }
});

test('取り出した年月日を YYYY-MM-DD にそろえ、読めない日付は null にする', () => {
  const read = (text: string) => matchedDate(text.match(/(\d+)年(\d+)月(\d+)日/));
  assert.equal(read('2027年1月2日(土)'), '2027-01-02');
  assert.equal(read('2026年12月31日(木)'), '2026-12-31');
  assert.equal(read('2026年2月29日'), null);
  assert.equal(read('1月2日'), null);
});

test('月や年をまたいで、日付に日数を足し引きする', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2026-12-30', 0), '2026-12-30');
});
