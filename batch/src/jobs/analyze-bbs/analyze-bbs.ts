import { fetchPublicUrl } from '../../http/public-http.ts';
import { checkBbsUrl } from '../check-bbs-url/check-bbs-url.ts';

type Store = {
  id: string;
  identifier?: string | null;
  hpBbsUrl?: string | null;
};

export async function analyzeBbs(
  storeId: string,
  request = fetch,
  accessBbs = (url: string) => checkBbsUrl(url, fetchPublicUrl),
): Promise<void> {
  const apiTarget = process.env.API_TARGET ?? 'http://127.0.0.1:8080';
  const storesUrl = new URL('/api/admin/happing-bars', apiTarget);
  const response = await request(storesUrl, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`店舗情報を取得できません (HTTP ${response.status})`);
  }

  const stores: Store[] = await response.json();
  const store = stores.find(({ id }) => id === storeId.toLowerCase());
  if (!store) {
    throw new Error('指定された店舗IDの店舗が見つかりません。');
  }
  if (store.identifier !== 'RED_DRAGON_HONTEN') {
    return;
  }
  const resultUrl = new URL(`${storesUrl.pathname}/${store.id}/bbs-analytics-results`, storesUrl);
  try {
    if (!store.hpBbsUrl?.trim()) {
      throw new Error('店舗の掲示板URLが設定されていません。');
    }
    await accessBbs(store.hpBbsUrl);
  } catch (error) {
    try {
      await saveResult('ERROR');
    } catch (saveError) {
      const accessMessage = error instanceof Error ? error.message : String(error);
      const saveMessage = saveError instanceof Error ? saveError.message : String(saveError);
      throw new Error(`${accessMessage} ${saveMessage}`, { cause: saveError });
    }
    throw error;
  }
  await saveResult('SUCCESS');

  async function saveResult(resultStatus: 'SUCCESS' | 'ERROR'): Promise<void> {
    try {
      const saved = await request(resultUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resultStatus }),
        signal: AbortSignal.timeout(10_000),
      });
      await saved.body?.cancel();
      if (!saved.ok) {
        throw new Error(`HTTP ${saved.status}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`掲示板アクセス結果を保存できませんでした。 ${message}`, { cause: error });
    }
  }
}
