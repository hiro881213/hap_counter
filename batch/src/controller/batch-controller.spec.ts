import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { analyzeBbs } from '../service/analyze-bbs.ts';
import { BbsHttpError } from '../service/check-bbs-url.ts';
import { handleBatchRequest } from './batch-controller.ts';

test('疎通確認APIは対象URLを処理し、解析APIは結果を保存してから応答する', async t => {
  const checkedUrls: string[] = [];
  const savedResults: Array<{ storeId: string; resultStatus: string }> = [];
  const successId = '550e8400-e29b-41d4-a716-446655440000';
  const failedId = '550e8400-e29b-41d4-a716-446655440001';
  const stores = [
    { id: successId, identifier: 'RED_DRAGON_HONTEN', hpBbsUrl: 'https://example.org/bbs/' },
    { id: failedId, identifier: 'RED_DRAGON_HONTEN', hpBbsUrl: 'https://example.org/missing/' },
  ];
  const targetDates: Array<string | undefined> = [];
  const untilSavedPosts: Array<boolean | undefined> = [];
  const runAnalysis = (storeId: string, options: Parameters<typeof analyzeBbs>[1] = {}) => {
    targetDates.push(options.targetDate);
    untilSavedPosts.push(options.untilSavedPost);
    return analyzeBbs(storeId, {
      ...options,
      findStore: async id => {
        const store = stores.find(s => s.id === id);
        return (
          store && {
            ...store,
            recentlyExecuted: savedResults.some(result => result.storeId === id),
            excludedAuthors: [],
            latestPostNo: null,
          }
        );
      },
      accessBbs: async url => {
        if (url === stores[1].hpBbsUrl) throw new BbsHttpError(404, '<h1>Not Found</h1>');
        return '<p>掲示板</p>';
      },
      saveResult: async (id, resultStatus) => {
        savedResults.push({ storeId: id, resultStatus });
      },
    });
  };
  const server = createServer((request, response) =>
    handleBatchRequest(
      request,
      response,
      async url => {
        checkedUrls.push(url.href);
        return { status: url.pathname === '/bbs/' ? 200 : 404 };
      },
      runAnalysis,
    ),
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve()))));

  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const endpoint = `http://127.0.0.1:${address.port}/batch-api/check-bbs-url`;
  const post = (body: string, contentType = 'application/json') =>
    fetch(endpoint, { method: 'POST', headers: { 'Content-Type': contentType }, body });

  assert.equal((await post(JSON.stringify({ url: 'https://example.org/bbs/' }))).status, 204);
  assert.equal((await post(JSON.stringify({ url: 'https://example.org/missing/' }))).status, 422);
  assert.equal((await post(JSON.stringify({ url: 'file:///tmp/bbs' }))).status, 422);
  assert.equal((await post(JSON.stringify({ url: 123 }))).status, 400);
  for (const body of ['{', '{}', 'null', '[]', '"https://example.org/bbs/"']) {
    assert.equal((await post(body)).status, 400);
  }
  assert.equal((await post('{}', 'text/plain')).status, 415);
  const wrongMethod = await fetch(endpoint);
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('Allow'), 'POST');
  assert.equal((await fetch(new URL('/batch-api/unknown', endpoint))).status, 404);
  assert.deepEqual(checkedUrls, ['https://example.org/bbs/', 'https://example.org/missing/']);

  const analyze = (storeId: string, skipRecentSuccess?: unknown, targetDate?: unknown, untilSavedPost?: unknown) =>
    fetch(new URL('/batch-api/analyze-bbs', endpoint), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeId, skipRecentSuccess, targetDate, untilSavedPost }),
    });
  const success = await analyze(successId);
  assert.equal(success.status, 200);
  assert.deepEqual(await success.json(), { html: '<p>掲示板</p>' });
  assert.equal((await analyze(successId)).status, 204);
  assert.equal((await analyze(successId, true)).status, 204);
  assert.equal((await analyze(successId, 'false')).status, 400);
  assert.deepEqual(savedResults, [
    {
      storeId: successId,
      resultStatus: 'SUCCESS',
    },
  ]);
  const rerun = await analyze(successId, false);
  assert.equal(rerun.status, 200);
  assert.deepEqual(await rerun.json(), { html: '<p>掲示板</p>' });
  assert.deepEqual(savedResults[1], { storeId: successId, resultStatus: 'SUCCESS' });
  const failed = await analyze(failedId);
  assert.equal(failed.status, 422);
  assert.deepEqual(await failed.json(), { html: '<h1>Not Found</h1>' });
  assert.equal((await analyze(failedId)).status, 204);
  assert.equal((await analyze('invalid')).status, 400);
  for (const date of ['2026-02-30', '2026/12/16', '', null, 20261216]) {
    assert.equal((await analyze(successId, true, date)).status, 400);
  }
  assert.deepEqual(new Set(targetDates), new Set([undefined]));
  assert.equal((await analyze(successId, true, '2026-12-16')).status, 204);
  assert.equal(targetDates.at(-1), '2026-12-16');
  assert.equal((await analyze(successId, true, undefined, 'true')).status, 400);
  assert.equal((await analyze(successId, true, '2026-12-16', true)).status, 400);
  assert.deepEqual(new Set(untilSavedPosts), new Set([undefined]));
  assert.equal((await analyze(successId, true, undefined, true)).status, 204);
  assert.equal(untilSavedPosts.at(-1), true);
  assert.deepEqual(savedResults.slice(2), [
    {
      storeId: failedId,
      resultStatus: 'ERROR',
    },
  ]);
});

test('人数解析APIは店舗の指定なしで全投稿の解析を実行し、失敗を 422 で返す', async t => {
  let calls = 0;
  let failure: Error | undefined = undefined;
  const logged = t.mock.method(console, 'error', () => {});
  const server = createServer((request, response) =>
    handleBatchRequest(
      request,
      response,
      async () => assert.fail('URLにはアクセスしない'),
      async () => assert.fail('BBS解析は実行しない'),
      async () => {
        calls++;
        if (failure) throw failure;
      },
    ),
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve()))));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const endpoint = `http://127.0.0.1:${address.port}/batch-api/analyze-visitors`;
  const run = () => fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });

  assert.equal((await fetch(endpoint)).status, 405);
  assert.equal((await fetch(endpoint, { method: 'POST' })).status, 415);
  assert.equal(calls, 0);
  assert.equal((await run()).status, 204);
  assert.equal(calls, 1);
  failure = new Error('DBエラー');
  assert.equal((await run()).status, 422);
  assert.equal(logged.mock.callCount(), 1);
});
