import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { checkBbsUrl } from './check-bbs-url.ts';

const id = '12345678-1234-1234-1234-123456789012';
const databaseUrl = 'postgres://localhost/test';
const bbsUrl = 'https://example.org/bbs';

function mockDatabase(t: TestContext, rows: { hp_bbs_url: string | null }[]) {
  t.mock.method(pg.Client.prototype, 'connect', async () => {});
  const close = t.mock.method(pg.Client.prototype, 'end', async () => {});
  t.mock.method(pg.Client.prototype, 'query', async (sql: string, params: string[]) => {
    assert.equal(sql, 'SELECT hp_bbs_url FROM happing_bar_info WHERE id = $1');
    assert.deepEqual(params, [id]);
    return { rows };
  });
  t.after(() => assert.equal(close.mock.callCount(), 1));
}

test('CLI は不正なIDを終了コード1で拒否する', () => {
  const script = fileURLToPath(new URL('../../cli/check-bbs-url.ts', import.meta.url));
  const result = spawnSync(process.execPath, [script, 'invalid'], { encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /UUID形式/);
});

test('接続先DBの指定がなければエラーになる', async () => {
  await assert.rejects(checkBbsUrl(id), /DATABASE_URL/);
});

test('登録URLのHTTP 200を成功と判定し、レスポンス本文を解放する', async (t) => {
  mockDatabase(t, [{ hp_bbs_url: bbsUrl }]);
  const response = new Response('掲示板');
  const request = t.mock.method(globalThis, 'fetch', async (_url: URL, _options: RequestInit) => response);

  assert.match(await checkBbsUrl(id, databaseUrl), /HTTP 200/);
  assert.equal(request.mock.callCount(), 1);
  const [url, options] = request.mock.calls[0].arguments;
  assert.equal(String(url), bbsUrl);
  assert.ok(options.signal instanceof AbortSignal);
  assert.equal(response.bodyUsed, true);
});

for (const [description, rows, expected] of [
  ['店舗が未登録', [], /店舗が見つかりません/],
  ['掲示板URLが未登録', [{ hp_bbs_url: null }], /掲示板URLが登録されていません/],
  ['掲示板URLがHTTP(S)以外', [{ hp_bbs_url: 'file:///tmp/bbs' }], /HTTP\(S\)/],
] as const) {
  test(`${description}の場合はHTTPリクエストを送らない`, async (t) => {
    mockDatabase(t, [...rows]);
    const request = t.mock.method(globalThis, 'fetch', async () => new Response());
    await assert.rejects(checkBbsUrl(id, databaseUrl), expected);
    assert.equal(request.mock.callCount(), 0);
  });
}

test('HTTP 404をエラーと判定する', async (t) => {
  mockDatabase(t, [{ hp_bbs_url: bbsUrl }]);
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));
  await assert.rejects(checkBbsUrl(id, databaseUrl), /HTTP 404/);
});

test('通信エラーを報告する', async (t) => {
  mockDatabase(t, [{ hp_bbs_url: bbsUrl }]);
  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('fetch failed');
  });
  await assert.rejects(checkBbsUrl(id, databaseUrl), /接続に失敗しました.*fetch failed/);
});

test('HTTPタイムアウトを10秒に設定し、タイムアウトを報告する', async (t) => {
  mockDatabase(t, [{ hp_bbs_url: bbsUrl }]);
  const timeout = t.mock.method(AbortSignal, 'timeout', (_delay: number) => AbortSignal.abort());
  t.mock.method(globalThis, 'fetch', async (_url: URL, options: RequestInit) => {
    options.signal?.throwIfAborted();
    throw new Error('タイムアウト用シグナルが設定されていません。');
  });
  await assert.rejects(checkBbsUrl(id, databaseUrl), /10秒でタイムアウト/);
  assert.deepEqual(timeout.mock.calls[0].arguments, [10_000]);
});
