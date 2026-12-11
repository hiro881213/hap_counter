import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import pg from 'pg';
import { saveBbsAnalyticsResult } from './save-bbs-analytics-result.ts';

const testDatabaseUrl = process.env.HAP_COUNTER_BATCH_TEST_DATABASE_URL;
const migrations = new URL('../../../../db/migration/ddl/V1_50/', import.meta.url);

test('PostgreSQL に失敗を追記し、成功時は対象店舗の古い履歴だけを削除する', {
  skip: !testDatabaseUrl && 'HAP_COUNTER_BATCH_TEST_DATABASE_URL が未設定',
}, async (t) => {
  const databaseUrl = new URL(testDatabaseUrl!);
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(databaseUrl.hostname));
  assert.equal(databaseUrl.pathname, '/hap_counter_test');
  const schema = `bbs_test_${randomUUID().replaceAll('-', '')}`;
  const client = new pg.Client({ connectionString: databaseUrl.href, connectionTimeoutMillis: 5_000 });
  await client.connect();
  t.after(async () => {
    try {
      await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    } finally {
      await client.end();
    }
  });
  await client.query(`CREATE SCHEMA ${schema}`);
  await client.query(`SET search_path TO ${schema}`);

  const files = (await readdir(migrations)).filter((name) => /^V\d+__.*\.sql$/.test(name))
    .sort((left, right) => left.localeCompare(right, 'en', { numeric: true }));
  for (const file of files) {
    await client.query(await readFile(new URL(file, migrations), 'utf8'));
  }
  databaseUrl.searchParams.set('options', `-c search_path=${schema}`);
  const previousDatabaseUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = databaseUrl.href;
  try {
    const storeId = randomUUID();
    const otherId = randomUUID();
    await client.query(
      `INSERT INTO happing_bar_info (id, name, identifier)
       VALUES ($1, '対象店舗', 'RED_DRAGON_HONTEN'), ($2, '別店舗', 'OTHER')`,
      [storeId, otherId],
    );
    await client.query(
      "INSERT INTO bbs_analytics_result (id, bar_id, result_status) VALUES ($1, $2, 'PENDING')",
      [randomUUID(), otherId],
    );

    await saveBbsAnalyticsResult(storeId, 'ERROR');
    await saveBbsAnalyticsResult(storeId, 'ERROR');
    const history = () => client.query(
      'SELECT id, result_status, last_executed_at, created_at FROM bbs_analytics_result WHERE bar_id = $1',
      [storeId],
    );
    const failed = (await history()).rows;
    assert.deepEqual(failed.map(({ result_status }) => result_status), ['ERROR', 'ERROR']);

    await saveBbsAnalyticsResult(storeId, 'SUCCESS');
    const { rows } = await history();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].result_status, 'SUCCESS');
    assert.ok(rows[0].last_executed_at instanceof Date);
    assert.deepEqual(rows[0].last_executed_at, rows[0].created_at);
    assert.ok(failed.every(({ id }) => id !== rows[0].id));

    await assert.rejects(saveBbsAnalyticsResult(otherId, 'SUCCESS'), /解析対象の店舗が見つかりません/);
    const otherHistory = await client.query('SELECT result_status FROM bbs_analytics_result WHERE bar_id = $1', [otherId]);
    assert.deepEqual(otherHistory.rows, [{ result_status: 'PENDING' }]);
  } finally {
    if (previousDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = previousDatabaseUrl;
    }
  }
});
