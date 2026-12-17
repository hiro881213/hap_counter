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

/** 保存済みの投稿からルールで来店人数を数えて保存する。storeId を省略した場合は全店舗を対象とする。 */
export async function analyzeVisitors({
  storeId,
  dryRun = false,
  findPosts = findUncountedPosts,
  save = saveVisitorAnalyses,
}: {
  storeId?: string;
  dryRun?: boolean;
  findPosts?: typeof findUncountedPosts;
  save?: typeof saveVisitorAnalyses;
} = {}): Promise<VisitorAnalysisSummary> {
  const summary: VisitorAnalysisSummary = { counted: 0, male: 0, female: 0, review: [], saved: 0 };
  const analyses = (await findPosts(storeId)).map(post => {
    const result = countVisitors(post);
    const count = 'count' in result ? result.count : null;
    if (count) {
      summary.counted++;
      summary.male += count.male;
      summary.female += count.female;
    } else if ('reason' in result) {
      summary.review.push({ storeId: post.storeId, internalNo: post.internalNo, reason: result.reason });
    }
    // 投稿日時が不明な場合は、画面の投稿日付と同じく取得日時を使う。
    return { postId: post.id, visitDate: businessDate(post.postedAt ?? post.createdAt), count };
  });
  if (!dryRun) summary.saved = await save(analyses);
  return summary;
}
