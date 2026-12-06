const timeoutMs = 10_000;

export async function checkBbsUrl(
  input: string,
  request: (url: URL, options: { signal: AbortSignal }) => Promise<Response> = fetch,
): Promise<string> {
  const url = URL.parse(input.trim());
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error(`掲示板URLには認証情報を含まない HTTP(S) URL を指定してください。`);
  }

  const signal = AbortSignal.timeout(timeoutMs);
  const response = await request(url, { signal }).catch((error: Error) => {
    const reason = signal.aborted ? '10秒でタイムアウトしました。' : error.message;
    throw new Error(`掲示板URLへの接続に失敗しました。 ${reason}`);
  });
  await response.body?.cancel();

  if (!response.ok) {
    throw new Error(`掲示板URLにアクセスできません (HTTP ${response.status})`);
  }
  return `掲示板URLにアクセスできました (HTTP ${response.status})`;
}
