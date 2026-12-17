import { sql } from 'kysely';
import type { BbsPost } from '../model/bbs-post.ts';
import type { VisitorCount } from '../model/visitor-count.ts';
import { getDatabase } from './database.ts';

export type UncountedPost = BbsPost & { id: string; storeId: string; createdAt: Date };

/** count が null の投稿は、ルールで読めなかった要確認の投稿として保存する。 */
export interface VisitorAnalysis {
  postId: string;
  visitDate: string;
  count: VisitorCount | null;
}

/** 未解析と前回読めなかった投稿を返す。来店情報が登録済みの投稿は対象外とする。 */
export async function findUncountedPosts(storeId?: string): Promise<UncountedPost[]> {
  return getDatabase()
    .selectFrom('single_bbs_info as post')
    .select([
      'post.bbs_id as id',
      'post.bar_id as storeId',
      'post.bbs_internal_no as internalNo',
      'post.author_name as authorName',
      'post.author_type as authorType',
      'post.title',
      'post.content',
      'post.posted_at as postedAt',
      'post.created_at as createdAt',
    ])
    .where(({ eb, or }) => or([eb('post.analysis_status', 'is', null), eb('post.analysis_status', '=', 'ERROR')]))
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom('bbs_visit_info as visit').select('visit.bbs_id').whereRef('visit.bbs_id', '=', 'post.bbs_id'),
        ),
      ),
    )
    .$if(storeId !== undefined, query => query.where('post.bar_id', '=', storeId!))
    .orderBy('post.bar_id')
    .orderBy('post.bbs_internal_no')
    .execute();
}

/**
 * ステータスと人数を1つの文でまとめて保存する。
 * 取得後に手動で保存された投稿は、行ロックの取得後に条件が再評価されるため上書きしない。
 * 保存した投稿の件数を返す。
 */
export async function saveVisitorAnalyses(analyses: readonly VisitorAnalysis[]): Promise<number> {
  if (analyses.length === 0) return 0;
  const rows = JSON.stringify(
    analyses.map(({ postId, visitDate, count }) => ({
      bbs_id: postId,
      visit_date: visitDate,
      male_count: count?.male ?? null,
      female_count: count?.female ?? null,
    })),
  );
  const { rows: saved } = await sql<{ bbs_id: string }>`
    WITH analysis AS (
      SELECT * FROM jsonb_to_recordset(${rows}::jsonb)
        AS a(bbs_id uuid, visit_date date, male_count integer, female_count integer)
    ), updated AS (
      UPDATE single_bbs_info AS post
      SET analysis_status = (CASE WHEN analysis.male_count IS NULL THEN 'ERROR' ELSE 'AUTO_RULE' END)::bbs_analysis_status
      FROM analysis
      WHERE post.bbs_id = analysis.bbs_id AND (post.analysis_status IS NULL OR post.analysis_status = 'ERROR')
      RETURNING post.bbs_id
    ), inserted AS (
      INSERT INTO bbs_visit_info (bbs_id, visit_date, male_count, female_count)
      SELECT bbs_id, visit_date, male_count, female_count
      FROM analysis JOIN updated USING (bbs_id)
      WHERE male_count IS NOT NULL
    )
    SELECT bbs_id FROM updated`.execute(getDatabase());
  return saved.length;
}
