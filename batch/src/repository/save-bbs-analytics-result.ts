import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import type { Compilable } from 'kysely';
import type { BbsAnalyticsResultStatus } from '../model/bbs-analytics.ts';
import type { Store } from '../model/store.ts';
import { executeTransaction, getDatabase } from './database.ts';

export async function saveBbsAnalyticsResult(
  storeId: string,
  status: BbsAnalyticsResultStatus,
  identifier: Store['identifier'],
): Promise<void> {
  const db = getDatabase();
  const resultId = randomUUID();
  const executedAt = sql<Date>`statement_timestamp()`;
  const targetStore = db
    .selectFrom('happing_bar_info')
    .where('id', '=', storeId)
    .where('identifier', 'is not distinct from', identifier ?? null);

  const queries: Compilable[] = [
    db.selectNoFrom(sql`set_config('statement_timeout', '10s', true)`.as('timeout')),
    // 同じ店舗の履歴更新を直列化し、保存と成功時の削除を一緒に確定する。
    targetStore.select('id').forNoKeyUpdate(),
    db
      .insertInto('bbs_analytics_result')
      .columns(['id', 'bar_id', 'last_executed_at', 'result_status', 'created_at'])
      .expression(
        targetStore.select([
          sql<string>`${resultId}::uuid`.as('id'),
          'id as bar_id',
          executedAt.as('last_executed_at'),
          sql<BbsAnalyticsResultStatus>`${status}::bbs_analytics_result_status`.as('result_status'),
          executedAt.as('created_at'),
        ]),
      ),
  ];
  if (status === 'SUCCESS') {
    queries.push(
      db
        .deleteFrom('bbs_analytics_result')
        // 対象の店舗がなく結果を保存しなかった場合は、履歴も削除しない。
        .where('bar_id', '=', ({ selectFrom }) =>
          selectFrom('bbs_analytics_result as saved').select('saved.bar_id').where('saved.id', '=', resultId),
        )
        .where('id', '!=', resultId),
    );
  }

  const [, lockedStore] = await executeTransaction(queries);
  if (!lockedStore.rowCount) {
    throw new Error('解析対象の店舗が見つかりません。');
  }
}
