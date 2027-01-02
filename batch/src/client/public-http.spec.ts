import assert from 'node:assert/strict';
import type { RequestOptions } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { fetchPublicUrl } from './public-http.ts';

test('管理画面用の疎通確認はプライベート・ループバック・リンクローカルへの接続を拒否する', async () => {
  for (const host of ['127.0.0.1', '10.0.0.1', '169.254.169.254', '[::1]', '[::ffff:127.0.0.1]']) {
    await assert.rejects(
      fetchPublicUrl(new URL(`http://${host}/`), { signal: AbortSignal.timeout(1000) }),
      /公開ネットワーク/,
    );
  }
});

test('管理画面用の疎通確認は標準ポート以外への接続を拒否する', async () => {
  await assert.rejects(
    fetchPublicUrl(new URL('https://example.org:8443/'), { signal: AbortSignal.timeout(1000) }),
    /公開 HTTP/,
  );
});

test('公開URLのリダイレクト先を検証し、HTMLが必要な場合は最終応答を読み取る', async t => {
  const { default: https } = await import('node:https');
  const { EventEmitter } = await import('node:events');
  const { syncBuiltinESMExports } = await import('node:module');
  const request = t.mock.method(
    https,
    'request',
    (
      url: URL,
      options: { headers: Record<string, string> },
      onResponse: (response: Readable & { statusCode: number; headers: Record<string, string> }) => void,
    ) => {
      assert.equal(options.headers['User-Agent'], 'hap-counter-bbs-check/1.0');
      const outgoing = new EventEmitter();
      return Object.assign(outgoing, {
        end() {
          if (url.pathname === '/large') {
            onResponse(
              Object.assign(Readable.from([Buffer.alloc(5 * 1024 * 1024), Buffer.from('x')]), {
                statusCode: 200,
                headers: {},
              }),
            );
            return;
          }
          if (url.pathname === '/final') {
            const chunks = [Buffer.from('<p>'), Buffer.from([0x8c, 0x66, 0x8e, 0xa6, 0x94, 0xc2]), Buffer.from('</p>')];
            onResponse(
              Object.assign(Readable.from(chunks), {
                statusCode: 200,
                headers: { 'content-type': 'text/html; charset=Shift_JIS' },
              }),
            );
            return;
          }
          onResponse(
            Object.assign(Readable.from([Buffer.from('redirect')]), {
              statusCode: 302,
              headers: { location: url.pathname === '/' ? 'http://127.0.0.1/' : '/final' },
            }),
          );
        },
      });
    },
  );
  syncBuiltinESMExports();
  try {
    await assert.rejects(
      fetchPublicUrl(new URL('https://8.8.8.8/'), { signal: AbortSignal.timeout(1000) }),
      /公開ネットワーク/,
    );
    assert.equal(request.mock.callCount(), 1);
    const result = await fetchPublicUrl(new URL('https://8.8.8.8/start'), {
      signal: AbortSignal.timeout(1000),
      includeHtml: true,
    });
    assert.deepEqual(result, { status: 200, html: '<p>掲示板</p>' });
    assert.equal(request.mock.callCount(), 3);

    const largePage = new URL('https://8.8.8.8/large');
    assert.deepEqual(await fetchPublicUrl(largePage, { signal: AbortSignal.timeout(1000) }), { status: 200 });
    await assert.rejects(
      fetchPublicUrl(largePage, { signal: AbortSignal.timeout(1000), includeHtml: true }),
      /5 MiBを超えました/,
    );
  } finally {
    request.mock.restore();
    syncBuiltinESMExports();
  }
});

test('続けて取得するページは同じ接続を使い、JSONの指定時だけPOSTで送り、使い終えた接続は短時間で閉じる', async t => {
  const { default: http } = await import('node:http');
  const { once } = await import('node:events');
  const { syncBuiltinESMExports } = await import('node:module');
  const received: Array<[string | undefined, string | undefined, string]> = [];
  const server = http.createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    received.push([request.method, request.headers['content-type'], body]);
    response.end(request.url);
  });
  const closed: Array<Promise<unknown>> = [];
  server.on('connection', socket => closed.push(once(socket, 'close')));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  const original = http.request;
  // 公開アドレスの検証は通したまま、接続先だけをテスト用のサーバーに差し替える。
  const request = t.mock.method(http, 'request', ((url: URL, options: RequestOptions, onResponse: () => void) =>
    original({ ...options, host: '127.0.0.1', port, path: url.pathname }, onResponse)) as typeof http.request);
  syncBuiltinESMExports();
  try {
    const bodies = {
      '/1': undefined,
      '/2': undefined,
      '/3': '{"limit":1}',
      '/4': new URLSearchParams({ 'data[id]': '1' }),
    };
    for (const [path, body] of Object.entries(bodies)) {
      const result = await fetchPublicUrl(new URL(path, 'http://8.8.8.8'), {
        signal: AbortSignal.timeout(5000),
        includeHtml: true,
        body,
      });
      assert.deepEqual(result, { status: 200, html: path });
    }
    assert.deepEqual(received, [
      ['GET', undefined, ''],
      ['GET', undefined, ''],
      ['POST', 'application/json', '{"limit":1}'],
      ['POST', 'application/x-www-form-urlencoded', 'data%5Bid%5D=1'],
    ]);
    assert.equal(closed.length, 1);
    await closed[0];
  } finally {
    request.mock.restore();
    syncBuiltinESMExports();
    server.close();
  }
});
