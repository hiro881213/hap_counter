import { createDailyThreadBbs, titledNoticeItems, titledThreads } from './daily-thread-bbs.ts';

/** 「【1月2日(土)のお知らせ！】」のような当日のスレッドが5:00に公開され、前日のスレッドは見られなくなる。 */
export const { fetch: fetchArabesque, parse: parseArabesque } = createDailyThreadBbs({
  ...titledThreads('h1'),
  noticeItems: titledNoticeItems,
  pageLinks: '.page-numbers',
  commentList: '.list-comment',
  staffName: 'ARABESQUE',
  // 前日のスレッドが残らず、店舗による書き写しも確認できないため、本文の日付を来店日とする。
  laterVisit: 'detach',
  // 当日のスレッドにしか書き込めず、コメントは番号の順に表示される。
  skipsSavedNos: true,
});
