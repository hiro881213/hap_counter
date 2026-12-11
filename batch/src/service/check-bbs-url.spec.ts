import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkBbsUrl } from './check-bbs-url.ts';

const bbsUrl = 'https://example.org/bbs';

test('CLI は不正なURLを終了コード1で拒否する', () => {
  const script = fileURLToPath(new URL('../controller/check-bbs-url-cli.ts', import.meta.url));
  const result = spawnSync(process.execPath, [script, 'invalid'], { encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /HTTP\(S\)/);
});

test('指定URLのHTTP 200を成功と判定し、レスポンス本文を解放する', async (t) => {
  const response = new Response('掲示板');
  const request = t.mock.method(globalThis, 'fetch', async (_url: URL, _options: RequestInit) => response);

  assert.equal(await checkBbsUrl(bbsUrl), 200);
  assert.equal(request.mock.callCount(), 1);
  const [url, options] = request.mock.calls[0].arguments;
  assert.equal(String(url), bbsUrl);
  assert.ok(options.signal instanceof AbortSignal);
  assert.equal(response.bodyUsed, true);
});

for (const [description, input] of [
  ['空欄', ' '],
  ['HTTP(S)以外', 'file:///tmp/bbs'],
  ['認証情報付き', 'https://user:password@example.org/bbs'],
] as const) {
  test(`${description}のURLにはHTTPリクエストを送らない`, async (t) => {
    const request = t.mock.method(globalThis, 'fetch', async () => new Response());
    await assert.rejects(checkBbsUrl(input), /HTTP\(S\)/);
    assert.equal(request.mock.callCount(), 0);
  });
}

test('HTTP 404をエラーと判定する', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));
  await assert.rejects(checkBbsUrl(bbsUrl), /HTTP 404/);
});

test('通信エラーを報告する', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('fetch failed');
  });
  await assert.rejects(checkBbsUrl(bbsUrl), /接続に失敗しました.*fetch failed/);
});

test('HTTPタイムアウトを10秒に設定し、タイムアウトを報告する', async (t) => {
  const timeout = t.mock.method(AbortSignal, 'timeout', (_delay: number) => AbortSignal.abort());
  t.mock.method(globalThis, 'fetch', async (_url: URL, options: RequestInit) => {
    options.signal?.throwIfAborted();
    throw new Error('タイムアウト用シグナルが設定されていません。');
  });
  await assert.rejects(checkBbsUrl(bbsUrl), /10秒でタイムアウト/);
  assert.deepEqual(timeout.mock.calls[0].arguments, [10_000]);
});
