import { countVisitors } from '../analyzer/visitor-count.ts';
import { findUncountedPosts, saveVisitorAnalyses } from '../repository/visitor-count-repository.ts';
import { businessDate } from '../shared/business-date.ts';

export interface VisitorAnalysisSummary {
  counted: number;
  male: number;
  female: number;
  /** ルールで読めず、要確認とした投稿。 */
  review: Array<{ storeId: string; internalNo: string; reason: string }>;
  /** 保存した投稿の件数。dryRun では 0 になる。 */
  saved: number;
}

/** 全店舗の未解析の投稿から、ルールで来店人数を数えて保存する。 */
export async function analyzeVisitors({
  dryRun = false,
  findPosts = findUncountedPosts,
  save = saveVisitorAnalyses,
}: {
  dryRun?: boolean;
  findPosts?: typeof findUncountedPosts;
  save?: typeof saveVisitorAnalyses;
} = {}): Promise<VisitorAnalysisSummary> {
  const summary: VisitorAnalysisSummary = { counted: 0, male: 0, female: 0, review: [], saved: 0 };
  const analyses = (await findPosts()).map(post => {
    // イベントへの返信のタイトルは、イベントのタイトル（日付や企画名）の写しで来店の記載ではないため、本文だけで数える。
    const result = countVisitors(post.eventDate ? { ...post, title: '' } : post);
    if (result.count) {
      summary.counted++;
      summary.male += result.count.male;
      summary.female += result.count.female;
    } else {
      summary.review.push({ storeId: post.storeId, internalNo: post.internalNo, reason: result.reason });
    }
    // 親スレッドがあればその来店日とする。投稿日時が不明な場合は、画面の投稿日付と同じく取得日時を使う。
    const visitDate = post.eventDate ?? businessDate(post.postedAt ?? post.createdAt);
    return { postId: post.id, visitDate, count: result.count };
  });
  if (!dryRun) summary.saved = await save(analyses);
  return summary;
}
