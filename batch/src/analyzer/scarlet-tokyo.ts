import * as v from 'valibot';
import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { ReplyBbs } from '../model/bbs-post.ts';
import { addDays, businessDate, isCalendarDate } from '../shared/business-date.ts';
import { parseShape } from '../shared/parse-shape.ts';
import { eligibleAuthor, parseGender, parseInternalNo, parseVisitTime } from './post-fields.ts';

/** 店舗のお知らせ（スカーレットSTAFF）と、来店予告への自動返信（STAFF）の投稿者名。 */
const staffName = /staff/i;

const commentsSchema = v.object({
  success: v.literal(true),
  data: v.array(
    v.object({
      // 来店日ごとのスレッド。「THREAD#2027-01-02」の形式。
      PK: v.string(),
      name: v.string(),
      gender: v.optional(v.string()),
      body: v.string(),
      createdAt: v.string(),
      parentCommentId: v.nullish(v.string()),
      isStaffReply: v.optional(v.boolean()),
    }),
  ),
});

/**
 * 取得日付の来店予告、省略した場合は前日・今日・翌日（5:00区切り）の来店予告を、来店日の順にJSONで返す。
 * 掲示板URLのHTMLには投稿が含まれないため、ページ内のスクリプトと同じAPIから取得する。1日分の全件が返る。
 */
export async function fetchScarletTokyo(
  url: URL,
  access: AccessBbs,
  { targetDate }: AnalysisRange,
  now = new Date(),
): Promise<string[]> {
  const today = businessDate(now);
  const pages: string[] = [];
  for (const date of targetDate ? [targetDate] : [addDays(today, -1), today, addDays(today, 1)]) {
    const commentsUrl = new URL('/api/comments', url);
    commentsUrl.searchParams.set('date', date);
    pages.push(await access(commentsUrl.href));
  }
  return pages;
}

/**
 * 来店日ごとのスレッドと、そのスレッドへの来店予告を、新しい順に返す。来店日は投稿者が選んだスレッドの日付とする。
 * 何日も前から投稿されるため、取得日付はスレッドを選ぶときに使い、投稿日時では絞り込まない。
 * 登録済みの投稿は保存時に除くため、投稿Noでも絞り込まない。
 */
export function parseScarletTokyo(json: string, excludedAuthors: readonly string[]): ReplyBbs {
  const { data } = parseShape(commentsSchema, JSON.parse(json), '掲示板の投稿データの形式が不正です。');
  const events = new Map<string, ReplyBbs['events'][number]>();
  const posts: ReplyBbs['posts'] = [];
  for (const { PK, name, gender, body, createdAt, parentCommentId, isStaffReply } of data) {
    // 来店予告への返信は、店舗の自動返信も含めて来店予告ではない。
    if (isStaffReply || parentCommentId || staffName.test(name)) continue;
    const authorName = eligibleAuthor(name, excludedAuthors);
    if (!authorName) continue;

    const visitDate = PK.replace(/^THREAD#/, '');
    if (!isCalendarDate(visitDate)) throw new Error('掲示板の投稿の来店日が取得できません。');
    // スレッドに番号がないため、来店日の数字（20270102）で代用する。
    const eventNo = parseInternalNo(visitDate.replaceAll('-', ''));
    events.set(eventNo, { internalNo: eventNo, visitDate });
    posts.push({
      // 投稿の番号は数字ではないため、投稿日時のミリ秒で代用する。
      ...parseVisitTime(createdAt),
      authorName,
      authorType: parseGender(gender?.toLowerCase()),
      // 掲示板にタイトルはない。
      title: '',
      content: body,
      eventNo,
    });
  }
  return { events: [...events.values()], posts };
}
