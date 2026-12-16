import { randomUUID } from 'node:crypto';
import type { BbsPost } from '../model/bbs-post.ts';
import { getDatabase } from './database.ts';

export async function findExcludedAuthors(storeId: string): Promise<string[]> {
  const rows = await getDatabase()
    .selectFrom('bbs_excluded_author')
    .select('author_name')
    .where('bar_id', '=', storeId)
    .execute();
  return rows.map(row => row.author_name.trim()).filter(Boolean);
}

/** 店舗に登録済みの最大の投稿Noを返す。投稿がなければ undefined を返す。 */
export async function findLatestPostNo(storeId: string): Promise<string | undefined> {
  const row = await getDatabase()
    .selectFrom('single_bbs_info')
    .select(({ fn }) => fn.max<string | null>('bbs_internal_no').as('latestNo'))
    .where('bar_id', '=', storeId)
    .executeTakeFirst();
  return row?.latestNo ?? undefined;
}

export async function saveBbsPosts(storeId: string, posts: readonly BbsPost[], executedAt: Date): Promise<void> {
  await getDatabase()
    .insertInto('single_bbs_info')
    .values(
      posts.map(post => ({
        bbs_id: randomUUID(),
        bar_id: storeId,
        bbs_internal_no: post.internalNo,
        author_name: post.authorName,
        title: post.title,
        content: post.content,
        created_at: executedAt,
        posted_at: post.postedAt,
        author_type: post.authorType,
      })),
    )
    .onConflict(conflict => conflict.columns(['bar_id', 'bbs_internal_no']).doNothing())
    .execute();
}
