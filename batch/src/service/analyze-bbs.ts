import { resolveAnalyzer } from '../analyzer/analyzer-registry.ts';
import { findExcludedAuthors, saveBbsPosts } from '../repository/bbs-post-repository.ts';
import { findAnalysisStore } from '../repository/store-repository.ts';
import { saveBbsAnalyticsResult } from '../repository/save-bbs-analytics-result.ts';
import { fetchBbsHtml } from './check-bbs-url.ts';

interface AnalyzeBbsOptions {
  skipRecentSuccess?: boolean;
  findStore?: typeof findAnalysisStore;
  accessBbs?: typeof fetchBbsHtml;
  findExcluded?: typeof findExcludedAuthors;
  savePosts?: typeof saveBbsPosts;
  saveResult?: typeof saveBbsAnalyticsResult;
}

export async function analyzeBbs(
  storeId: string,
  {
    skipRecentSuccess: skipRecentExecution = true,
    findStore = findAnalysisStore,
    accessBbs = fetchBbsHtml,
    findExcluded = findExcludedAuthors,
    savePosts = saveBbsPosts,
    saveResult = saveBbsAnalyticsResult,
  }: AnalyzeBbsOptions = {},
): Promise<string | undefined> {
  const executedAt = new Date();
  const store = await findStore(storeId.toLowerCase());
  if (!store) throw new Error('指定された店舗IDの店舗が見つかりません。');
  if (skipRecentExecution && store.recentlyExecuted) return;
  const { identifier, id } = store;
  if (!identifier) return;
  const url = store.hpBbsUrl?.trim() ?? '';

  let html: string | undefined;
  let analysisError: Error | undefined;
  try {
    const analyzer = resolveAnalyzer(identifier, url);
    if (!analyzer) return;
    html = await accessBbs(analyzer.requestUrl);
    const excludedAuthors = await findExcluded(id);
    const posts = analyzer.parse(html, excludedAuthors);
    if (posts.length) await savePosts(id, posts, executedAt);
  } catch (error) {
    analysisError = error instanceof Error ? error : new Error(String(error));
  }

  try {
    await saveResult(id, analysisError ? 'ERROR' : 'SUCCESS', identifier);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const message = `掲示板アクセス結果を保存できませんでした。 ${reason}`;
    throw new Error(analysisError ? `${analysisError.message} ${message}` : message, { cause: error });
  }
  if (analysisError) {
    throw analysisError;
  }
  return html;
}
