import { isHttpUrl } from '../../shared/http-url.ts';

const timeoutMs = 10_000;

export async function checkBbsUrl(
  input: string,
  request: (url: URL, options: { signal: AbortSignal }) => Promise<{ status: number; body?: Response['body'] }> = fetch,
): Promise<number> {
  const url = URL.parse(input.trim());
  if (!isHttpUrl(url)) {
    throw new Error('掲示板URLには認証情報を含まない HTTP(S) URL を指定してください。');
  }

  const signal = AbortSignal.timeout(timeoutMs);
  const { status, body } = await request(url, { signal }).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    const reason = signal.aborted ? '10秒でタイムアウトしました。' : message;
    throw new Error(`掲示板URLへの接続に失敗しました。 ${reason}`);
  });
  await body?.cancel();

  if (status < 200 || status >= 300) {
    throw new Error(`掲示板URLにアクセスできません (HTTP ${status})`);
  }
  return status;
}
