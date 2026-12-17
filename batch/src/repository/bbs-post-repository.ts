import { randomUUID } from 'node:crypto';
import type { BbsPost } from '../model/bbs-post.ts';
import { getDatabase } from './database.ts';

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
