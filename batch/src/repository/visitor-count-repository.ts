import { sql } from 'kysely';
import type { BbsPost } from '../model/bbs-post.ts';
import type { VisitorCount } from '../model/visitor-count.ts';
import { getDatabase } from './database.ts';

export type UncountedPost = BbsPost & {
  id: string;
  storeId: string;
  createdAt: Date;
  /** 親スレッドのイベントの来店日（YYYY-MM-DD）。親スレッドがない場合は null になる。 */
  eventDate: string | null;
};

/**
 * count が null の投稿は、ルールで読めなかった要確認の投稿として、来店日と人数なしで保存する。
 * 来店日を1つに決められなかった投稿は visitDate も null になる。
 */
export interface VisitorAnalysis {
  postId: string;
  visitDate: string | null;
  count: VisitorCount | null;
}

const postColumns = [
  'post.bbs_id as id',
  'post.bar_id as storeId',
  'post.bbs_internal_no as internalNo',
  'post.author_name as authorName',
  'post.author_type as authorType',
  'post.title',
  'post.content',
  'post.posted_at as postedAt',
  'post.created_at as createdAt',
] as const;

/** 全店舗の未解析（analysis_status が NULL）の投稿を返す。来店情報が登録済みの投稿は、人数を上書きしないよう対象外とする。 */
export async function findUncountedPosts(): Promise<UncountedPost[]> {
  return getDatabase()
    .selectFrom('single_bbs_info as post')
    .select(postColumns)
    .select(sql<string | null>`NULL`.as('eventDate'))
    .where('post.analysis_status', 'is', null)
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom('bbs_visit_info as visit').select('visit.bbs_id').whereRef('visit.bbs_id', '=', 'post.bbs_id'),
        ),
      ),
    )
    .unionAll(
      getDatabase()
        .selectFrom('reply_bbs_info as post')
        .leftJoin('event_thread as thread', 'thread.thread_id', 'post.parent_thread_id')
        .select(postColumns)
        .select(sql<string | null>`thread.visit_date::text`.as('eventDate'))
        .where('post.analysis_status', 'is', null)
        .where(({ not, exists, selectFrom }) =>
          not(
            exists(
              selectFrom('bbs_visit_info as visit')
                .select('visit.reply_bbs_id')
                .whereRef('visit.reply_bbs_id', '=', 'post.bbs_id'),
            ),
          ),
        ),
    )
    .orderBy('storeId')
    .orderBy('internalNo')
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
      unknown_gender_count: count?.unknown ?? null,
    })),
  );
  const { rows: saved } = await sql<{ bbs_id: string }>`
    WITH analysis AS (
      SELECT * FROM jsonb_to_recordset(${rows}::jsonb)
        AS a(bbs_id uuid, visit_date date, male_count integer, female_count integer,
             unknown_gender_count integer)
    ), status AS (
      SELECT bbs_id, (CASE WHEN male_count IS NULL THEN 'ERROR' ELSE 'AUTO_RULE' END)::bbs_analysis_status AS value
      FROM analysis
    ), updated_single AS (
      UPDATE single_bbs_info AS post SET analysis_status = status.value
      FROM status
      WHERE post.bbs_id = status.bbs_id AND post.analysis_status IS NULL
      RETURNING post.bbs_id
    ), updated_reply AS (
      UPDATE reply_bbs_info AS post SET analysis_status = status.value
      FROM status
      WHERE post.bbs_id = status.bbs_id AND post.analysis_status IS NULL
      RETURNING post.bbs_id
    ), updated AS (
      SELECT bbs_id, bbs_id AS single_id, NULL::uuid AS reply_id FROM updated_single
      UNION ALL
      SELECT bbs_id, NULL, bbs_id FROM updated_reply
    ), inserted AS (
      INSERT INTO bbs_visit_info (bbs_id, reply_bbs_id, visit_date, male_count, female_count, unknown_gender_count)
      SELECT single_id, reply_id, visit_date, male_count, female_count, unknown_gender_count
      FROM analysis JOIN updated USING (bbs_id)
      WHERE male_count IS NOT NULL
    )
    SELECT bbs_id FROM updated`.execute(getDatabase());
  return saved.length;
}
