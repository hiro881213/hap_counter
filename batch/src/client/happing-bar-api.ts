import type { Store } from '../model/store.ts';

export async function fetchStores(request = fetch): Promise<Store[]> {
  const apiTarget = process.env.API_TARGET ?? 'http://127.0.0.1:8080';
  const storesUrl = new URL('/api/admin/happing-bars', apiTarget);
  const response = await request(storesUrl, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`店舗情報を取得できません (HTTP ${response.status})`);
  }

  return response.json();
}
