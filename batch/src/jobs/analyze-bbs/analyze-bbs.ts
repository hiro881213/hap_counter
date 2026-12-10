import { fetchPublicUrl } from '../../http/public-http.ts';
import { checkBbsUrl } from '../check-bbs-url/check-bbs-url.ts';

type Store = {
  id: string;
  identifier?: string | null;
  hpBbsUrl?: string | null;
};

export async function analyzeBbs(
  storeId: string,
  fetchStores = fetch,
  accessBbs = (url: string) => checkBbsUrl(url, fetchPublicUrl),
): Promise<void> {
  const apiTarget = process.env.API_TARGET ?? 'http://127.0.0.1:8080';
  const response = await fetchStores(new URL('/api/admin/happing-bars', apiTarget), {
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
  if (!store.hpBbsUrl?.trim()) {
    throw new Error('店舗の掲示板URLが設定されていません。');
  }

  await accessBbs(store.hpBbsUrl);
}
