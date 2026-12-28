import { sql } from 'kysely';
import type { Store } from '../model/store.ts';
import { getDatabase } from './database.ts';

export type AnalysisStore = Store & {
  recentlyExecuted: boolean;
  excludedAuthors: string[];
  /** 登録済みの最大の投稿No。来店履歴に登録して削除した投稿も含め、投稿がなければ null になる。 */
  latestPostNo: string | null;
};

/** DBとの往復を減らすため、解析に必要な情報を店舗と一緒に取得する。 */
export async function findAnalysisStore(storeId: string): Promise<AnalysisStore | undefined> {
  const store = await getDatabase()
    .selectFrom('happing_bar_info as store')
    .select(['store.id', 'store.identifier', 'store.hp_bbs_url as hpBbsUrl'])
    .select(({ exists, selectFrom }) =>
      exists(
        selectFrom('bbs_analytics_result as history')
          .select('history.id')
          .whereRef('history.bar_id', '=', 'store.id')
          .where('history.last_executed_at', '>', sql<Date>`statement_timestamp() - interval '3 minutes'`)
          .where('history.last_executed_at', '<=', sql<Date>`statement_timestamp()`),
      )
        .$castTo<boolean>()
        .as('recentlyExecuted'),
    )
    .select(({ selectFrom }) => [
      sql<string[]>`array(${selectFrom('bbs_excluded_author as excluded')
        .select('excluded.author_name')
        .whereRef('excluded.bar_id', '=', 'store.id')})`.as('excludedAuthors'),
      sql<string | null>`greatest(${selectFrom('single_bbs_info as post')
        .select(({ fn }) => fn.max('post.bbs_internal_no').as('latestNo'))
        .whereRef('post.bar_id', '=', 'store.id')}, ${selectFrom('reply_bbs_info as reply')
        .select(({ fn }) => fn.max('reply.bbs_internal_no').as('latestNo'))
        .whereRef('reply.bar_id', '=', 'store.id')}, ${selectFrom('bbs_processed_visit as processed')
        .select(({ fn }) => fn.max('processed.bbs_internal_no').as('latestNo'))
        .whereRef('processed.bar_id', '=', 'store.id')})`.as('latestPostNo'),
    ])
    .where('store.id', '=', storeId)
    .executeTakeFirst();
  return store && { ...store, excludedAuthors: store.excludedAuthors.map(name => name.trim()).filter(Boolean) };
}
