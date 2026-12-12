import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import type { BbsAnalyticsResultStatus } from '../model/bbs-analytics.ts';
import { getDatabase } from './database.ts';

export async function saveBbsAnalyticsResult(
  storeId: string,
  status: BbsAnalyticsResultStatus,
  identifier: string,
): Promise<void> {
  const db = getDatabase();

  await db.transaction().execute(async transaction => {
    await sql`SET LOCAL statement_timeout = '10s'`.execute(transaction);
    // 同じ店舗の履歴更新を直列化し、保存と成功時の削除を一緒に確定する。
    const store = await transaction
      .selectFrom('happing_bar_info')
      .select('id')
      .where('id', '=', storeId)
      .where('identifier', '=', identifier)
      .forNoKeyUpdate()
      .executeTakeFirst();
    if (!store) {
      throw new Error('解析対象の店舗が見つかりません。');
    }

    const resultId = randomUUID();
    const executedAt = sql<Date>`statement_timestamp()`;
    await transaction
      .insertInto('bbs_analytics_result')
      .values({
        id: resultId,
        bar_id: storeId,
        last_executed_at: executedAt,
        result_status: status,
        created_at: executedAt,
      })
      .execute();

    if (status === 'SUCCESS') {
      await transaction
        .deleteFrom('bbs_analytics_result')
        .where('bar_id', '=', storeId)
        .where('id', '!=', resultId)
        .execute();
    }
  });
}
