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
