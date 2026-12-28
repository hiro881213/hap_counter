import type { Transaction } from 'kysely';
import type { EventThread, ReplyBbs, ReplyBbsPost } from '../model/bbs-post.ts';
import { businessDate } from '../shared/business-date.ts';
import { postValues, withoutProcessed } from './bbs-post-repository.ts';
import { getDatabase, type Database } from './database.ts';

/**
 * 返信投稿型の掲示板の、未登録のイベントスレッドと投稿を登録する。登録済みかどうかは店舗と掲示板内番号で判定する。
 * 来店日を過ぎたスレッドは集計時に削除されるため、新しく登録する返信がある場合だけ登録し、削除後に復活させない。
 */
export async function saveReplyBbs(storeId: string, bbs: ReplyBbs, executedAt: Date): Promise<void> {
  await getDatabase()
    .transaction()
    .execute(async db => {
      const posts = await withoutSaved(db, storeId, await withoutProcessed(db, storeId, bbs.posts));
      const repliedNos = new Set(posts.map(post => post.eventNo));
      const today = businessDate(executedAt);
      const events = bbs.events.filter(event => event.visitDate >= today || repliedNos.has(event.internalNo));
      const threadIds = await saveThreads(db, storeId, events);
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

/** 登録済みの投稿を除く。 */
async function withoutSaved(
  db: Transaction<Database>,
  storeId: string,
  posts: readonly ReplyBbsPost[],
): Promise<readonly ReplyBbsPost[]> {
  if (!posts.length) return posts;
  const saved = await db
    .selectFrom('reply_bbs_info')
    .select('bbs_internal_no')
    .where('bar_id', '=', storeId)
    .where(
      'bbs_internal_no',
      'in',
      posts.map(post => post.internalNo),
    )
    .execute();
  const savedNos = new Set(saved.map(row => row.bbs_internal_no));
  return posts.filter(post => !savedNos.has(post.internalNo));
}

/** 未登録のスレッドを登録し、登録済みのものも含めて、投稿Noごとのスレッドの ID を返す。 */
async function saveThreads(
  db: Transaction<Database>,
  storeId: string,
  events: readonly EventThread[],
): Promise<Map<string, string>> {
  if (!events.length) return new Map();
  await db
    .insertInto('event_thread')
    .values(events.map(event => ({ bar_id: storeId, bbs_internal_no: event.internalNo, visit_date: event.visitDate })))
    .onConflict(conflict => conflict.columns(['bar_id', 'bbs_internal_no']).doNothing())
    .execute();
  // 登録済みのスレッドの ID は INSERT では返らないため、まとめて取得する。
  // 返信を登録するまでに集計で削除されないよう、ロックする。
  const threads = await db
    .selectFrom('event_thread')
    .select(['thread_id', 'bbs_internal_no'])
    .where('bar_id', '=', storeId)
    .where(
      'bbs_internal_no',
      'in',
      events.map(event => event.internalNo),
    )
    .forKeyShare()
    .execute();
  return new Map(threads.map(thread => [thread.bbs_internal_no, thread.thread_id]));
}
