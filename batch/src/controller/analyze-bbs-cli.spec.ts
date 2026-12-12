import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./analyze-bbs-cli.ts', import.meta.url));
const storeId = '550e8400-e29b-41d4-a716-446655440000';

test('店舗IDの省略、不正な形式、余分な引数を拒否する', () => {
  for (const args of [[], ['invalid'], [storeId, storeId], [storeId, '--skip-recent-success=0']]) {
    const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /使い方/);
  }
});

test('CLI は false を指定した場合だけ成功履歴を確認せず店舗を取得する', () => {
  const env = { ...process.env, DATABASE_URL: '' };
  const mockFetch = 'data:text/javascript,globalThis.fetch=async()=>Response.json([])';
  for (const flag of [[], ['--skip-recent-success=true'], ['--skip-recent-success=false']]) {
    const result = spawnSync(process.execPath, ['--import', mockFetch, cli, storeId, ...flag], {
      encoding: 'utf8',
      env,
    });

    assert.equal(result.status, 1);
    assert.match(result.stderr, flag[0]?.endsWith('false') ? /店舗が見つかりません/ : /DATABASE_URL/);
  }
});
