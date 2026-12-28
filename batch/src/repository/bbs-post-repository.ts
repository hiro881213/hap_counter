import { randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import type { BbsPost } from '../model/bbs-post.ts';
import { getDatabase, type Database } from './database.ts';

// single_bbs_info と reply_bbs_info の VARCHAR の上限文字数。
const maxLength = { authorName: 32, title: 126, content: 300 } as const;

/**
 * 上限を超える値は、1件のために全件の保存が失敗しないよう上限の文字数で切り詰める。
 * PostgreSQL の VARCHAR は文字単位で数えるため、絵文字などのサロゲートペアを分割しない。
 */
export function truncateToLength(value: string, length: number): string {
  if (value.length <= length) return value;
  const chars = Array.from(value);
  return chars.length <= length ? value : chars.slice(0, length).join('');
}

/** 投稿を、個別投稿型と返信投稿型のテーブルに共通する列の値に変換する。 */
export function postValues(storeId: string, post: BbsPost, executedAt: Date) {
  return {
    bbs_id: randomUUID(),
    bar_id: storeId,
    bbs_internal_no: post.internalNo,
    author_name: truncateToLength(post.authorName, maxLength.authorName),
    title: truncateToLength(post.title, maxLength.title),
    content: truncateToLength(post.content, maxLength.content),
    created_at: executedAt,
    posted_at: post.postedAt,
    author_type: post.authorType,
  };
}

/** 来店履歴に登録して削除した投稿は、二重に数えないよう登録し直さないため除く。 */
export async function withoutProcessed<Post extends BbsPost>(
  db: Kysely<Database>,
  storeId: string,
  posts: readonly Post[],
): Promise<Post[]> {
  if (!posts.length) return [];
  const processed = await db
    .selectFrom('bbs_processed_visit')
    .select('bbs_internal_no')
    .where('bar_id', '=', storeId)
    .where(
      'bbs_internal_no',
      'in',
      posts.map(post => post.internalNo),
    )
    .execute();
  const processedNos = new Set(processed.map(row => row.bbs_internal_no));
  return posts.filter(post => !processedNos.has(post.internalNo));
}

export async function saveBbsPosts(storeId: string, posts: readonly BbsPost[], executedAt: Date): Promise<void> {
  const newPosts = await withoutProcessed(getDatabase(), storeId, posts);
  if (!newPosts.length) return;
  await getDatabase()
    .insertInto('single_bbs_info')
    .values(newPosts.map(post => postValues(storeId, post, executedAt)))
    .onConflict(conflict => conflict.columns(['bar_id', 'bbs_internal_no']).doNothing())
    .execute();
}
