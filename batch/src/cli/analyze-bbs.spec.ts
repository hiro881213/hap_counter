import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./analyze-bbs.ts', import.meta.url));
const storeId = '550e8400-e29b-41d4-a716-446655440000';

test('店舗IDを1つ受け取り正常終了する', () => {
  const result = spawnSync(process.execPath, [cli, storeId], { encoding: 'utf8' });

  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
});

test('店舗IDの省略、不正な形式、余分な引数を拒否する', () => {
  for (const args of [[], ['invalid'], [storeId, storeId]]) {
    const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /使い方/);
  }
});
