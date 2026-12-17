import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./analyze-visitors-cli.ts', import.meta.url));
const storeId = '550e8400-e29b-41d4-a716-446655440000';
const run = (args: string[]) =>
  spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', env: { ...process.env, DATABASE_URL: '' } });

test('人数解析 CLI は対象の省略、不正な形式、余分な引数を拒否する', () => {
  for (const args of [[], ['invalid'], ['--dry-run'], [storeId, storeId], ['--all', '--dry-run', '--dry-run']]) {
    const result = run(args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /使い方/);
  }
});

test('人数解析 CLI は店舗IDと全店舗の指定を受け付け、DATABASE_URL を必要とする', () => {
  for (const args of [[storeId], ['--all'], [storeId, '--dry-run'], ['--all', '--dry-run']]) {
    const result = run(args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /DATABASE_URL/);
  }
});
