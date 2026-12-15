import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { BbsAnalyticsResultStatus } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';

interface Database {
  happing_bar_info: {
    id: string;
    identifier: string | null;
    hp_bbs_url: string | null;
  };
  bbs_excluded_author: {
    bar_id: string;
    author_name: string;
  };
  single_bbs_info: {
    analysis_status: 'ERROR' | 'AUTO_AI' | 'MANUAL' | null;
    bbs_id: string;
    bar_id: string;
    bbs_internal_no: string;
    author_name: string;
    title: string;
    content: string;
    author_type: BbsPost['authorType'];
    posted_at: Date | null;
    created_at: Date;
  };
  bbs_analytics_result: {
    id: string;
    bar_id: string;
    last_executed_at: Date | null;
    result_status: BbsAnalyticsResultStatus | 'PENDING';
    created_at: Date;
  };
}

let database: Kysely<Database> | undefined;

export function getDatabase(): Kysely<Database> {
  if (database) return database;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL が設定されていません。');
  }

  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 10_000 });
  pool.on('error', error => console.error('待機中のDB接続でエラーが発生しました。', error.message));
  database = new Kysely<Database>({
    dialect: new PostgresDialect({ pool }),
  });
  return database;
}

export async function closeDatabase(): Promise<void> {
  const db = database;
  database = undefined;
  await db?.destroy();
}
