import { randomUUID } from 'node:crypto';
import pg from 'pg';

export const bbsAnalyticsStoreIdentifier = 'RED_DRAGON_HONTEN';

type ResultStatus = 'SUCCESS' | 'ERROR';

export async function saveBbsAnalyticsResult(storeId: string, status: ResultStatus): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL が設定されていません。');
  }

  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10_000 });
  try {
    await client.connect();
    await client.query('BEGIN');
    try {
      await client.query("SET LOCAL statement_timeout = '10s'");
      // 同じ店舗の履歴更新を直列化し、保存と成功時の削除を一緒に確定する。
      const store = await client.query(
        `SELECT id FROM happing_bar_info
         WHERE id = $1 AND identifier = $2
         FOR NO KEY UPDATE`,
        [storeId, bbsAnalyticsStoreIdentifier],
      );
      if (store.rowCount === 0) {
        throw new Error('解析対象の店舗が見つかりません。');
      }

      const resultId = randomUUID();
      await client.query(
        `INSERT INTO bbs_analytics_result (id, bar_id, last_executed_at, result_status, created_at)
         VALUES ($1, $2, statement_timestamp(), $3, statement_timestamp())`,
        [resultId, storeId, status],
      );
      if (status === 'SUCCESS') {
        await client.query('DELETE FROM bbs_analytics_result WHERE bar_id = $1 AND id <> $2', [storeId, resultId]);
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    }
  } finally {
    await client.end();
  }
}
