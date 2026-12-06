import pg from 'pg';

const { Client } = pg;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const timeoutMs = 10_000;

async function findBbsUrl(id: string, connectionString: string): Promise<string | null> {
  const client = new Client({
    connectionString,
    connectionTimeoutMillis: timeoutMs,
    query_timeout: timeoutMs,
  });

  try {
    await client.connect();
    const { rows } = await client.query<{ hp_bbs_url: string | null }>(
      'SELECT hp_bbs_url FROM happing_bar_info WHERE id = $1',
      [id],
    );
    if (rows.length === 0) {
      throw new Error(`店舗が見つかりません (${id})`);
    }
    return rows[0].hp_bbs_url;
  } finally {
    await client.end();
  }
}

export async function checkBbsUrl(id: string, connectionString?: string): Promise<string> {
  if (!uuidPattern.test(id)) {
    throw new Error('店舗IDをUUID形式で指定してください。');
  }

  if (!connectionString) {
    throw new Error('DATABASE_URL を設定してください。');
  }

  const storedUrl = await findBbsUrl(id, connectionString);
  if (!storedUrl?.trim()) {
    throw new Error(`掲示板URLが登録されていません (${id})`);
  }

  const url = URL.parse(storedUrl.trim());
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error(`掲示板URLには認証情報を含まない HTTP(S) URL を指定してください (${id})`);
  }

  const signal = AbortSignal.timeout(timeoutMs);
  const response = await fetch(url, { signal }).catch((error: Error) => {
    const reason = signal.aborted ? '10秒でタイムアウトしました。' : error.message;
    throw new Error(`掲示板URLへの接続に失敗しました (${id})。 ${reason}`);
  });
  await response.body?.cancel();

  if (!response.ok) {
    throw new Error(`掲示板URLにアクセスできません (${id}, HTTP ${response.status})`);
  }
  return `掲示板URLにアクセスできました (${id}, HTTP ${response.status})`;
}
