import { fetchPublicUrl } from '../../http/public-http.ts';
import { checkBbsUrl } from '../check-bbs-url/check-bbs-url.ts';
import { bbsAnalyticsStoreIdentifier, saveBbsAnalyticsResult } from './save-bbs-analytics-result.ts';

type Store = {
  id: string;
  identifier?: string | null;
  hpBbsUrl?: string | null;
};

export async function analyzeBbs(
  storeId: string,
  request = fetch,
  accessBbs = (url: string) => checkBbsUrl(url, fetchPublicUrl),
  saveResult = saveBbsAnalyticsResult,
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
  if (store.identifier !== bbsAnalyticsStoreIdentifier) {
    return;
  }
  let accessError: Error | undefined;
  try {
    if (!store.hpBbsUrl?.trim()) {
      throw new Error('店舗の掲示板URLが設定されていません。');
    }
    await accessBbs(store.hpBbsUrl);
  } catch (error) {
    accessError = error instanceof Error ? error : new Error(String(error));
  }

  try {
    await saveResult(store.id, accessError ? 'ERROR' : 'SUCCESS');
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const message = `掲示板アクセス結果を保存できませんでした。 ${reason}`;
    throw new Error(accessError ? `${accessError.message} ${message}` : message, { cause: error });
  }
  if (accessError) {
    throw accessError;
  }
}
