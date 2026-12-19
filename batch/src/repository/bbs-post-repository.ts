import { randomUUID } from 'node:crypto';
import type { BbsPost } from '../model/bbs-post.ts';
import { getDatabase } from './database.ts';

// single_bbs_info の VARCHAR の上限文字数。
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

export async function saveBbsPosts(storeId: string, posts: readonly BbsPost[], executedAt: Date): Promise<void> {
  await getDatabase()
    .insertInto('single_bbs_info')
    .values(
      posts.map(post => ({
        bbs_id: randomUUID(),
        bar_id: storeId,
        bbs_internal_no: post.internalNo,
        author_name: truncateToLength(post.authorName, maxLength.authorName),
        title: truncateToLength(post.title, maxLength.title),
        content: truncateToLength(post.content, maxLength.content),
        created_at: executedAt,
        posted_at: post.postedAt,
        author_type: post.authorType,
      })),
    )
    .onConflict(conflict => conflict.columns(['bar_id', 'bbs_internal_no']).doNothing())
    .execute();
}
