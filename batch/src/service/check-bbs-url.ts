import { fetchPublicUrl } from '../client/public-http.ts';
import type { RequestBody } from '../model/bbs-analytics.ts';
import { isHttpUrl } from '../shared/http-url.ts';

const timeoutMs = 10_000;

async function requestBbs<T>(
  input: string,
  request: (url: URL, options: { signal: AbortSignal }) => Promise<T>,
): Promise<T> {
  const url = URL.parse(input.trim());
  if (!isHttpUrl(url)) {
    throw new Error('掲示板URLには認証情報を含まない HTTP(S) URL を指定してください。');
  }

  const signal = AbortSignal.timeout(timeoutMs);
  return request(url, { signal }).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    const reason = signal.aborted ? '10秒でタイムアウトしました。' : message;
    throw new Error(`掲示板URLへの接続に失敗しました。 ${reason}`);
  });
}

export class BbsHttpError extends Error {
  readonly html?: string;

  constructor(status: number, html?: string) {
    super(`掲示板URLにアクセスできません (HTTP ${status})`);
    this.html = html;
  }
}

function assertSuccessfulStatus(status: number, html?: string): void {
  if (status < 200 || status >= 300) throw new BbsHttpError(status, html);
}

export async function checkBbsUrl(
  input: string,
  request: (url: URL, options: { signal: AbortSignal }) => Promise<{ status: number; body?: Response['body'] }> = fetch,
): Promise<number> {
  const { status, body } = await requestBbs(input, request);
  await body?.cancel();
  assertSuccessfulStatus(status);
  return status;
}

export async function fetchBbsHtml(input: string, body?: RequestBody): Promise<string> {
  const { status, html } = await requestBbs(input, (url, options) =>
    fetchPublicUrl(url, { ...options, includeHtml: true, body }),
  );
  assertSuccessfulStatus(status, html);
  return html ?? '';
}
