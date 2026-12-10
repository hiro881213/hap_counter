import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { handleBatchRequest } from './server.ts';

test('疎通確認APIは対象URLを処理し、成功と失敗をHTTPステータスで返す', async (t) => {
  const checkedUrls: string[] = [];
  const analyzedStores: string[] = [];
  const successId = '550e8400-e29b-41d4-a716-446655440000';
  const failedId = '550e8400-e29b-41d4-a716-446655440001';
  const server = createServer((request, response) => handleBatchRequest(request, response, async (url) => {
    checkedUrls.push(url.href);
    return { status: url.pathname === '/bbs/' ? 200 : 404 };
  }, async (storeId) => {
    analyzedStores.push(storeId);
    if (storeId === failedId) throw new Error('BBS failed');
  }));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve()),
  ));

  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const endpoint = `http://127.0.0.1:${address.port}/batch-api/check-bbs-url`;
  const post = (body: string, contentType = 'application/json') =>
    fetch(endpoint, { method: 'POST', headers: { 'Content-Type': contentType }, body });

  assert.equal((await post(JSON.stringify({ url: 'https://example.org/bbs/' }))).status, 204);
  assert.equal((await post(JSON.stringify({ url: 'https://example.org/missing/' }))).status, 422);
  assert.equal((await post(JSON.stringify({ url: 'file:///tmp/bbs' }))).status, 422);
  assert.equal((await post(JSON.stringify({ url: 123 }))).status, 400);
  assert.equal((await post('{')).status, 400);
  assert.equal((await post('{}', 'text/plain')).status, 415);
  assert.equal((await fetch(endpoint)).status, 405);
  assert.deepEqual(checkedUrls, ['https://example.org/bbs/', 'https://example.org/missing/']);

  const analyze = (storeId: string) => fetch(new URL('/batch-api/analyze-bbs', endpoint), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storeId }),
  });
  assert.equal((await analyze(successId)).status, 204);
  assert.equal((await analyze(failedId)).status, 422);
  assert.equal((await analyze('invalid')).status, 400);
  assert.deepEqual(analyzedStores, [successId, failedId]);
});
