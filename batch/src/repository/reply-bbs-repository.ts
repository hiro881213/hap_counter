import type { ReplyBbs } from '../model/bbs-post.ts';
import { postValues } from './bbs-post-repository.ts';
import { getDatabase } from './database.ts';

/** 返信投稿型の掲示板の、未登録のイベントスレッドと投稿を登録する。登録済みかどうかは店舗と掲示板内番号で判定する。 */
export async function saveReplyBbs(storeId: string, { events, posts }: ReplyBbs, executedAt: Date): Promise<void> {
  await getDatabase()
    .transaction()
    .execute(async db => {
      const threadIds = new Map<string, string>();
      if (events.length) {
        await db
          .insertInto('event_thread')
          .values(
            events.map(event => ({
              bar_id: storeId,
              bbs_internal_no: event.internalNo,
              visit_date: event.visitDate,
            })),
          )
          .onConflict(conflict => conflict.columns(['bar_id', 'bbs_internal_no']).doNothing())
          .execute();
        // 登録済みのスレッドのIDは INSERT では返らないため、まとめて取得する。
        const threads = await db
          .selectFrom('event_thread')
          .select(['thread_id', 'bbs_internal_no'])
          .where('bar_id', '=', storeId)
          .where(
            'bbs_internal_no',
            'in',
            events.map(event => event.internalNo),
          )
          .execute();
        for (const thread of threads) threadIds.set(thread.bbs_internal_no, thread.thread_id);
      }
      if (!posts.length) return;
      await db
        .insertInto('reply_bbs_info')
        .values(
          posts.map(post => ({
            ...postValues(storeId, post, executedAt),
            parent_thread_id: (post.eventNo && threadIds.get(post.eventNo)) || null,
          })),
        )
        .onConflict(conflict => conflict.columns(['bar_id', 'bbs_internal_no']).doNothing())
        .execute();
    });
}
