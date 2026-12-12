import assert from 'node:assert/strict';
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
