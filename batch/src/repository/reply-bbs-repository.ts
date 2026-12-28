import { sql } from 'kysely';
import type { ReplyBbs } from '../model/bbs-post.ts';
import { postValues } from './bbs-post-repository.ts';
import { getDatabase } from './database.ts';

/**
 * 返信投稿型の掲示板の、未登録のイベントスレッドと投稿を登録する。
 * event_thread に掲示板内番号がないため、同じ店舗・同じ来店日のスレッドがあれば登録済みとみなす。
 */
export async function saveReplyBbs(storeId: string, { eventDates, posts }: ReplyBbs, executedAt: Date): Promise<void> {
  await getDatabase()
    .transaction()
    .execute(async db => {
      // 同時に解析しても同じイベントスレッドを重ねて登録しないよう、店舗ごとに直列化する。
      await db.selectFrom('happing_bar_info').select('id').where('id', '=', storeId).forNoKeyUpdate().execute();
      const threadIds = new Map<string, string>();
      if (eventDates.length) {
        const saved = await db
          .selectFrom('event_thread')
          .select(['thread_id', sql<string>`visit_date::text`.as('visitDate')])
          .where('bar_id', '=', storeId)
          .where('visit_date', 'in', eventDates)
          .orderBy('created_at', 'desc')
          .orderBy('thread_id')
          .execute();
        for (const row of saved) threadIds.set(row.visitDate, row.thread_id);
        const newDates = eventDates.filter(date => !threadIds.has(date));
        if (newDates.length) {
          const inserted = await db
            .insertInto('event_thread')
            .values(newDates.map(date => ({ bar_id: storeId, visit_date: date })))
            .returning(['thread_id', sql<string>`visit_date::text`.as('visitDate')])
            .execute();
          for (const row of inserted) threadIds.set(row.visitDate, row.thread_id);
        }
      }
      if (!posts.length) return;
      await db
        .insertInto('reply_bbs_info')
        .values(
          posts.map(post => ({
            ...postValues(storeId, post, executedAt),
            parent_thread_id: (post.eventDate && threadIds.get(post.eventDate)) || null,
          })),
        )
        .onConflict(conflict => conflict.columns(['bar_id', 'bbs_internal_no']).doNothing())
        .execute();
    });
}
