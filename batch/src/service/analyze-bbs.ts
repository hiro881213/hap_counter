import { fetchStores } from '../client/happing-bar-api.ts';
import { bbsAnalyticsStoreIdentifier } from '../model/bbs-analytics.ts';
import { hasRecentBbsAnalyticsSuccess, saveBbsAnalyticsResult } from '../repository/save-bbs-analytics-result.ts';
import { fetchBbsHtml } from './check-bbs-url.ts';

interface AnalyzeBbsOptions {
  skipRecentSuccess?: boolean;
  request?: typeof fetch;
  accessBbs?: (url: string) => Promise<string>;
  saveResult?: typeof saveBbsAnalyticsResult;
  hasRecentSuccess?: typeof hasRecentBbsAnalyticsSuccess;
}

export async function analyzeBbs(
  storeId: string,
  {
    skipRecentSuccess = true,
    request = fetch,
    accessBbs = fetchBbsHtml,
    saveResult = saveBbsAnalyticsResult,
    hasRecentSuccess = hasRecentBbsAnalyticsSuccess,
  }: AnalyzeBbsOptions = {},
): Promise<string | undefined> {
  const normalizedStoreId = storeId.toLowerCase();
  if (skipRecentSuccess && (await hasRecentSuccess(normalizedStoreId))) {
    return;
  }
  const stores = await fetchStores(request);
  const store = stores.find(({ id }) => id === normalizedStoreId);
  if (!store) {
    throw new Error('指定された店舗IDの店舗が見つかりません。');
  }
  if (store.identifier !== bbsAnalyticsStoreIdentifier) {
    return;
  }
  let html: string | undefined;
  let accessError: Error | undefined;
  try {
    if (!store.hpBbsUrl?.trim()) {
      throw new Error('店舗の掲示板URLが設定されていません。');
    }
    html = await accessBbs(store.hpBbsUrl);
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
  return html;
}
