import assert from 'node:assert/strict';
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

test('公開URLには疎通確認用のUser-Agentを送り、リダイレクト先も検証する', async (t) => {
  const { default: https } = await import('node:https');
  const { EventEmitter } = await import('node:events');
  const { syncBuiltinESMExports } = await import('node:module');
  const request = t.mock.method(https, 'request', (
    _url: URL,
    options: { headers: Record<string, string> },
    onResponse: (response: { statusCode: number; headers: { location: string }; destroy(): void }) => void,
  ) => {
    assert.equal(options.headers['User-Agent'], 'hap-counter-bbs-check/1.0');
    const outgoing = new EventEmitter();
    return Object.assign(outgoing, {
      end() {
        onResponse({ statusCode: 302, headers: { location: 'http://127.0.0.1/' }, destroy() {} });
      },
    });
  });
  syncBuiltinESMExports();
  try {
    await assert.rejects(
      fetchPublicUrl(new URL('https://8.8.8.8/'), { signal: AbortSignal.timeout(1000) }),
      /公開ネットワーク/,
    );
    assert.equal(request.mock.callCount(), 1);
  } finally {
    request.mock.restore();
    syncBuiltinESMExports();
  }
});
