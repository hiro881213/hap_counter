import { resolveAnalyzer } from '../analyzer/analyzer-registry.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { saveBbsPosts } from '../repository/bbs-post-repository.ts';
import { saveReplyBbs } from '../repository/reply-bbs-repository.ts';
import { findAnalysisStore } from '../repository/store-repository.ts';
import { saveBbsAnalyticsResult } from '../repository/save-bbs-analytics-result.ts';
import { fetchBbsHtml } from './check-bbs-url.ts';

interface AnalyzeBbsOptions {
  skipRecentSuccess?: boolean;
  /** 取得する投稿の日付（YYYY-MM-DD、5:00区切り）。省略時は最新のページを取得する。 */
  targetDate?: string;
  /** 登録済みの最大の投稿Noに届くまでページを遡り、それより新しい投稿を登録する。未登録なら最新のページを取得する。 */
  untilSavedPost?: boolean;
  findStore?: typeof findAnalysisStore;
  accessBbs?: typeof fetchBbsHtml;
  savePosts?: typeof saveBbsPosts;
  saveReplies?: typeof saveReplyBbs;
  saveResult?: typeof saveBbsAnalyticsResult;
}

export async function analyzeBbs(
  storeId: string,
  {
    skipRecentSuccess: skipRecentExecution = true,
    targetDate,
    untilSavedPost = false,
    findStore = findAnalysisStore,
    accessBbs = fetchBbsHtml,
    savePosts = saveBbsPosts,
    saveReplies = saveReplyBbs,
    saveResult = saveBbsAnalyticsResult,
  }: AnalyzeBbsOptions = {},
): Promise<string | undefined> {
  const executedAt = new Date();
  const store = await findStore(storeId.toLowerCase());
  if (!store) throw new Error('指定された店舗IDの店舗が見つかりません。');
  if (skipRecentExecution && store.recentlyExecuted) return;
  const { identifier, id } = store;
  const url = store.hpBbsUrl?.trim() ?? '';

  let html: string | undefined;
  let analysisError: Error | undefined;
  try {
    const analyzer = resolveAnalyzer(identifier, url);
    const range = untilSavedPost ? { latestSavedNo: store.latestPostNo ?? undefined } : { targetDate };
    const pages = await analyzer.fetch(accessBbs, range, store.excludedAuthors);
    html = analyzer.join(pages);
    // 途中で失敗して最大の投稿Noだけが進まないよう、全ページの取得後にまとめて登録する。
    const { parse, parseReplyBbs } = analyzer;
    if (parseReplyBbs) {
      const parsed = pages.map(page => parseReplyBbs(page, store.excludedAuthors, range));
      const events = uniquePosts(parsed.flatMap(page => page.events));
      const posts = uniquePosts(parsed.flatMap(page => page.posts));
      if (events.length || posts.length) await saveReplies(id, { events, posts }, executedAt);
    } else {
      const posts = uniquePosts(pages.flatMap(page => parse(page, store.excludedAuthors, range)));
      if (posts.length) await savePosts(id, posts, executedAt);
    }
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

/** ページを順に取得する間に新しい投稿が増えると、同じ投稿が次のページにも現れるため1件にまとめる。 */
function uniquePosts<Post extends Pick<BbsPost, 'internalNo'>>(posts: readonly Post[]): Post[] {
  return [...new Map(posts.map(post => [post.internalNo, post])).values()];
}
