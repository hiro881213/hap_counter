import type { CheerioAPI } from 'cheerio/slim';
import type { EventThread } from '../model/bbs-post.ts';
import { createDailyThreadBbs, threadNo } from './daily-thread-bbs.ts';
import { parseEventDate } from './thread-bbs.ts';

/**
 * 「1月2日（土）のB-DASH！！」のような日ごとのスレッドを返す。日付のないお知らせは除く。
 * 一覧には年がないため、現在に最も近い年とする。
 */
function readThreads($: CheerioAPI, now: Date): EventThread[] {
  return $('#list-topics > li')
    .toArray()
    .flatMap(element => {
      const thread = $(element);
      const visitDate = parseEventDate(thread.children('.h4').text(), now);
      if (!visitDate) return [];
      return [{ internalNo: threadNo(thread.find('.list-topics-btn a').attr('href')), visitDate }];
    });
}

/**
 * タイトルの日付を返す。「2027/01/01 金曜日のご来店予告」の見出しは公開日で、
 * 休業日の後は開催日と違うため、年を決めるためだけに使う。
 */
function readThreadDate($: CheerioAPI): string | null {
  const published = $('.single-topics-notice-list h2')
    .text()
    .match(/\d{4}\/\d{2}\/\d{2}/)?.[0]
    .replaceAll('/', '-');
  return published ? parseEventDate($('.single-topics-head h1').text(), new Date(published)) : null;
}

export const { fetch: fetchBDash, parse: parseBDash } = createDailyThreadBbs({
  readThreads,
  pageLinks: '.page-numbers',
  readThreadDate,
  commentList: '.list-comment',
  staffName: 'B-DASH',
  laterVisit: 'detach',
  // 開催日の前から書き込まれたコメントや、後から承認されたコメントは、登録済みの投稿より番号が古いことがある。
  skipsSavedNos: false,
});
