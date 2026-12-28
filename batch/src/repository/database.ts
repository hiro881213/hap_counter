import { Kysely, PostgresDialect } from 'kysely';
import type { Compilable, Generated } from 'kysely';
import pg from 'pg';
import type { BbsAnalyticsResultStatus } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';

interface PostTable {
  analysis_status: 'ERROR' | 'AUTO_AI' | 'MANUAL' | 'AUTO_RULE' | null;
  bbs_id: string;
  bar_id: string;
  bbs_internal_no: string;
  author_name: string;
  title: string;
  content: string;
  author_type: BbsPost['authorType'];
  posted_at: Date | null;
  created_at: Date;
}

export interface Database {
  happing_bar_info: {
    id: string;
    identifier: string | null;
    hp_bbs_url: string | null;
  };
  bbs_excluded_author: {
    bar_id: string;
    author_name: string;
  };
  single_bbs_info: PostTable;
  /** 返信投稿型の掲示板の投稿 */
  reply_bbs_info: PostTable & { parent_thread_id: string | null };
  event_thread: {
    thread_id: Generated<string>;
    bar_id: string;
    bbs_internal_no: string;
    visit_date: string;
  };
  bbs_visit_info: {
    /** 個別投稿型の投稿は bbs_id、返信投稿型の投稿は reply_bbs_id に紐付ける。 */
    bbs_id: string | null;
    reply_bbs_id: string | null;
    visit_date: string;
    male_count: number;
    female_count: number;
    unknown_gender_count: number;
  };
  /** 来店履歴に登録して削除した投稿の来店情報 */
  bbs_processed_visit: {
    bar_id: string;
    bbs_internal_no: string;
    visit_date: string;
  };
  bbs_analytics_result: {
    id: string;
    bar_id: string;
    last_executed_at: Date | null;
    result_status: BbsAnalyticsResultStatus | 'PENDING';
    created_at: Date;
  };
}

// 接続の確立には1秒以上かかるため、続けて解析する間は使い回す。
// 開発用DBが無操作で停止する5分より短くし、切断済みの接続を使わないようにする。
const idleTimeoutMillis = 4 * 60 * 1000;

// 証明書またはホスト名を検証しない可能性がある sslmode。
const weakSslModes = new Set(['prefer', 'require', 'verify-ca']);

/**
 * 接続文字列の sslmode が require などの場合は verify-full にし、バックエンドと同じく証明書とホスト名を検証する。
 * neon deploy が出力する sslmode=require は、pg の次のメジャー版で証明書を検証しない設定に変わるため上書きする。
 * sslmode がない、または disable の場合は、SSL を使わないローカルのテスト用DBのためにそのまま使う。
 * URL として読めない接続文字列（ソケットのパスなど）は、pg の解釈に任せる。
 */
export function withVerifiedSsl(connectionString: string): string {
  const url = URL.parse(connectionString);
  if (!url || !weakSslModes.has(url.searchParams.get('sslmode') ?? '')) return connectionString;
  url.searchParams.set('sslmode', 'verify-full');
  return url.toString();
}

let pool: pg.Pool | undefined;
let database: Kysely<Database> | undefined;

export function getDatabase(): Kysely<Database> {
  if (database) return database;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL が設定されていません。');
  }

  pool = new pg.Pool({
    connectionString: withVerifiedSsl(connectionString),
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis,
    keepAlive: true,
    pipeline: true,
  });
  pool.on('error', error => console.error('待機中のDB接続でエラーが発生しました。', error.message));
  database = new Kysely<Database>({
    dialect: new PostgresDialect({ pool }),
  });
  return database;
}

/**
 * 前の結果を待たずに実行できるクエリを、1つのトランザクションとしてまとめて送る。
 * DBとの往復が1回で済む。途中で失敗した場合は、後続の COMMIT がロールバックになる。
 */
export async function executeTransaction(queries: readonly Compilable[]): Promise<pg.QueryResult[]> {
  getDatabase();
  const client = await pool!.connect();
  try {
    const results = await Promise.allSettled([
      client.query('BEGIN'),
      ...queries.map(query => {
        const { sql, parameters } = query.compile();
        return client.query(sql, [...parameters]);
      }),
      client.query('COMMIT'),
    ]);
    // 最初の失敗が原因で、それ以降は中断されたトランザクションのエラーになる。
    const values = results.map(result => {
      if (result.status === 'rejected') throw result.reason;
      return result.value;
    });
    return values.slice(1, -1);
  } finally {
    client.release();
  }
}

export async function closeDatabase(): Promise<void> {
  const db = database;
  database = undefined;
  pool = undefined;
  await db?.destroy();
}
