import { randomUUID } from 'node:crypto';
import { Kysely, PostgresDialect, sql } from 'kysely';
import pg from 'pg';
import { bbsAnalyticsStoreIdentifier, type BbsAnalyticsResultStatus } from '../model/bbs-analytics.ts';

interface Database {
  happing_bar_info: {
    id: string;
    identifier: string;
  };
  bbs_analytics_result: {
    id: string;
    bar_id: string;
    last_executed_at: Date | null;
    result_status: BbsAnalyticsResultStatus | 'PENDING';
    created_at: Date;
  };
}

function openDatabase(): Kysely<Database> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL が設定されていません。');
  }

  return new Kysely<Database>({
    dialect: new PostgresDialect({
      pool: new pg.Pool({ connectionString, connectionTimeoutMillis: 10_000 }),
    }),
  });
}

export async function hasRecentBbsAnalyticsSuccess(storeId: string): Promise<boolean> {
  const db = openDatabase();
  try {
    const result = await db.selectFrom('bbs_analytics_result')
      .select('id')
      .where('bar_id', '=', storeId)
      .where('result_status', '=', 'SUCCESS')
      .where('last_executed_at', '>=', sql<Date>`statement_timestamp() - interval '3 minutes'`)
      .where('last_executed_at', '<=', sql<Date>`statement_timestamp()`)
      .limit(1)
      .executeTakeFirst();
    return result !== undefined;
  } finally {
    await db.destroy();
  }
}

export async function saveBbsAnalyticsResult(storeId: string, status: BbsAnalyticsResultStatus): Promise<void> {
  const db = openDatabase();

  try {
    await db.transaction().execute(async (transaction) => {
      await sql`SET LOCAL statement_timeout = '10s'`.execute(transaction);
      // 同じ店舗の履歴更新を直列化し、保存と成功時の削除を一緒に確定する。
      const store = await transaction.selectFrom('happing_bar_info')
        .select('id')
        .where('id', '=', storeId)
        .where('identifier', '=', bbsAnalyticsStoreIdentifier)
        .forNoKeyUpdate()
        .executeTakeFirst();
      if (!store) {
        throw new Error('解析対象の店舗が見つかりません。');
      }

      const resultId = randomUUID();
      const executedAt = sql<Date>`statement_timestamp()`;
      await transaction.insertInto('bbs_analytics_result')
        .values({
          id: resultId,
          bar_id: storeId,
          last_executed_at: executedAt,
          result_status: status,
          created_at: executedAt,
        })
        .execute();

      if (status === 'SUCCESS') {
        await transaction.deleteFrom('bbs_analytics_result')
          .where('bar_id', '=', storeId)
          .where('id', '!=', resultId)
          .execute();
      }
    });
  } finally {
    await db.destroy();
  }
}
