import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./check-bbs-url-cli.ts', import.meta.url));

test('疎通確認 CLI は引数の省略と余分な引数を拒否する', () => {
  for (const args of [[], ['https://example.org/bbs', 'extra']]) {
    const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
    assert.ifError(result.error);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /使い方/);
  }
});

test('CLI は不正なURLを終了コード1で拒否する', () => {
  const result = spawnSync(process.execPath, [script, 'invalid'], { encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /HTTP\(S\)/);
});
