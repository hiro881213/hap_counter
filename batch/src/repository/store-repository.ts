import { sql } from 'kysely';
import type { Store } from '../model/store.ts';
import { getDatabase } from './database.ts';

export type AnalysisStore = Store & { recentlyExecuted: boolean };

export function findAnalysisStore(storeId: string): Promise<AnalysisStore | undefined> {
  return getDatabase()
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
    .where('store.id', '=', storeId)
    .executeTakeFirst();
}
