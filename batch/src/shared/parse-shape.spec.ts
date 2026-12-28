import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as v from 'valibot';
import { parseShape } from './parse-shape.ts';

const schema = v.object({ data: v.array(v.object({ name: v.string() })) });

test('形が合う値は、定義した項目だけを返す', () => {
  assert.deepEqual(parseShape(schema, { data: [{ name: '山田', id: 1 }], count: 1 }, '形式が不正です。'), {
    data: [{ name: '山田' }],
  });
});

test('形が違う場合は、最初に違った項目の場所を添えてエラーにする', () => {
  for (const [value, message] of [
    [null, '形式が不正です。'],
    [{}, '形式が不正です。（data）'],
    [{ data: [{ name: '山田' }, { name: 1 }, {}] }, '形式が不正です。（data.1.name）'],
  ] as const) {
    assert.throws(() => parseShape(schema, value, '形式が不正です。'), { message });
  }
});
