import type { CheerioAPI } from 'cheerio/slim';
import type { EventThread } from '../model/bbs-post.ts';
import { isCalendarDate } from '../shared/business-date.ts';
import { canonicalThreadNo, createDailyThreadBbs, threadNo } from './daily-thread-bbs.ts';

/** 「12月30日（水）のアグリーアブル！！」のような日ごとのスレッドを、一覧の日付と一緒に返す。 */
function readThreads($: CheerioAPI): EventThread[] {
  return $('.postlist > li')
    .toArray()
    .map(element => {
      const thread = $(element);
      const internalNo = threadNo(thread.find('.postlist-txt > a').attr('href'));
      const visitDate = thread.find('.postlist-date time').attr('datetime');
      if (!isCalendarDate(visitDate)) throw new Error('掲示板のスレッドの日付が取得できません。');
      return { internalNo, visitDate };
    });
}

/** スレッドの番号と、「2026年12月30日(水)のご来店予告」の見出しの日付を返す。 */
function readEvent($: CheerioAPI): EventThread {
  const internalNo = canonicalThreadNo($);
  const [, year, month, day] =
    $('.comment .pagesubttl')
      .text()
      .match(/(\d{4})年(\d{1,2})月(\d{1,2})日/) ?? [];
  const visitDate = `${year}-${month?.padStart(2, '0')}-${day?.padStart(2, '0')}`;
  if (!isCalendarDate(visitDate)) throw new Error('掲示板のスレッドの日付が取得できません。');
  return { internalNo, visitDate };
}

export const { fetch: fetchAgreeable, parse: parseAgreeable } = createDailyThreadBbs({
  readThreads,
  pageLinks: '.pagination .page-numbers',
  readEvent,
  commentList: '.comment-list',
  // 店舗が前日までに届いた当日の来店予告を、当日のスレッドに書き写すときの印。
  copiedMark: /\s*来店予告済み?$/,
  laterVisit: 'exclude',
  skipsSavedNos: true,
});
