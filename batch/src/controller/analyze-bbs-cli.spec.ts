import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./analyze-bbs-cli.ts', import.meta.url));
const storeId = '550e8400-e29b-41d4-a716-446655440000';

test('店舗IDの省略、不正な形式、余分な引数を拒否する', () => {
  for (const args of [
    [],
    ['invalid'],
    ['--target-date=2026-12-16'],
    [storeId, storeId],
    [storeId, '--skip-recent-success=0'],
    [storeId, '--target-date=2026-02-30'],
    [storeId, '--target-date=2026-12-16', '--target-date=2026-12-15'],
  ]) {
    const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /使い方/);
  }
});

test('CLI はスキップや取得日付の指定に関わらず店舗取得に DATABASE_URL を必要とする', () => {
  const env = { ...process.env, DATABASE_URL: '' };
  for (const flag of [
    [],
    ['--skip-recent-success=true'],
    ['--skip-recent-success=false'],
    ['--target-date=2026-12-16'],
    ['--target-date=2026-12-16', '--skip-recent-success=false'],
  ]) {
    const result = spawnSync(process.execPath, [cli, storeId, ...flag], {
      encoding: 'utf8',
      env,
    });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /DATABASE_URL/);
  }
});
