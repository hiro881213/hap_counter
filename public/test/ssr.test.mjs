// ビルド済みの SSR サーバーを起動し、API の代わりのサーバーにつないで応答を確認する。
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import { after, before, test } from 'node:test';

const server = new URL('../dist/public/server/server.mjs', import.meta.url).pathname;
const apiRequests = [];
let api;
let ssr;
let port;

// fetch では変更できない Host ヘッダーと、正規化前のパスを送る。
async function get(path, headers = {}) {
  const [response] = await once(request({ port, path, headers }).end(), 'response');
  let body = '';
  for await (const chunk of response) body += chunk;
  return { status: response.statusCode, body };
}

async function freePort() {
  const probe = createServer().listen(0);
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  return port;
}

before(async () => {
  api = createServer((req, res) => {
    apiRequests.push(req.url);
    res.setHeader('content-type', 'text/plain');
    res.end('SSR-API');
  }).listen(0);
  await once(api, 'listening');
  port = await freePort();
  ssr = spawn(process.execPath, [server], {
    env: { ...process.env, NODE_ENV: 'production', PORT: port, API_TARGET: `http://localhost:${api.address().port}` },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await once(ssr.stdout, 'data');
});

after(() => {
  ssr?.kill();
  api?.close();
});

test('API の結果と Ionic の部品を含む HTML を返し、取得結果をブラウザーに引き継ぐ', async () => {
  const { status, body } = await get('/');
  assert.equal(status, 200);
  assert.match(body, /<title>hap_counter<\/title>/);
  assert.match(body, /<p role="status">SSR-API<\/p>/);
  assert.match(body, /<ion-toolbar[^>]*hydrated/);
  assert.match(body, /<script id="ng-state"[^>]*>[^<]*SSR-API/);
});

test('JavaScript の読み込み前に本文を隠さない', async () => {
  const { body } = await get('/');
  assert.doesNotMatch(body, /<[^>]+ hidden(=""|>| )/);
  assert.doesNotMatch(body, /class="[^"]*ion-page-invisible/);
});

test('存在しないページは 404 で返す', async () => {
  const { status, body } = await get('/missing');
  assert.equal(status, 404);
  assert.match(body, /ページが見つかりません/);
});

test('公開画面で使う API だけを転送する', async () => {
  assert.deepEqual(await get('/api/test'), { status: 200, body: 'SSR-API' });
  apiRequests.length = 0;
  for (const path of ['/api/admin/locations', '/API/admin/locations', '/api/test/../admin/locations']) {
    assert.equal((await get(path)).status, 404, path);
  }
  assert.deepEqual(apiRequests, []);
});

test('許可していないホスト名と // で始まるパスは 400 で断る', async () => {
  assert.equal((await get('/', { host: 'example.com' })).status, 400);
  assert.equal((await get('//example.com/')).status, 400);
});
