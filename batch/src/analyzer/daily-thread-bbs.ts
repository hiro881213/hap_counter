import type { CheerioAPI } from 'cheerio/slim';
import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { EventThread, ReplyBbs } from '../model/bbs-post.ts';
import { addDays, businessDate, isCalendarDate } from '../shared/business-date.ts';
import { childPageUrl, lastPageNo, loadBbsHtml } from './html-page.ts';
import { eligibleAuthor, isNewerNo, japanTime, parseAuthorSymbol, parseInternalNo } from './post-fields.ts';
import { parseEventDate } from './thread-bbs.ts';
import { readVisitDate } from './visit-date.ts';

interface DailyThreadBbsOptions {
  /** 一覧のページから、日ごとのスレッドを新しい順に返す。 */
  readThreads: ($: CheerioAPI, now: Date) => EventThread[];
  /**
   * 一覧の記事のセレクター。休業日などで日ごとのスレッドが一覧からなくなる掲示板で指定し、
   * お知らせの記事だけが残っている場合は、失敗ではなくスレッドなしとする。
   */
  noticeItems?: string;
  /** 一覧のページ送りのセレクター。 */
  pageLinks: string;
  /** スレッドのページから、スレッドの日付（YYYY-MM-DD）を返す。読めない場合は、日付以外の値を返す。 */
  readThreadDate: ($: CheerioAPI) => string | null;
  /** コメントの一覧のセレクター。 */
  commentList: string;
  /** 店舗がログインせずに投稿するときの投稿者名。 */
  staffName?: string;
  /** 店舗が来店予告を書き写すときに、投稿者名の後に付ける印。 */
  copiedMark?: RegExp;
  /**
   * 「明日行きます」のような、スレッドの日付より後の日の来店予告の扱い。
   * exclude は、店舗がその日のスレッドに書き写す掲示板で、二重に数えないよう除く。
   * detach は、書き写されない掲示板で、本文の日付を来店日とするため、イベントへの返信ではない投稿として返す。
   */
  laterVisit: 'exclude' | 'detach';
  /** 登録済みの最大の投稿No以下のコメントを除くか。古い番号のコメントが後から表示される掲示板では false にする。 */
  skipsSavedNos: boolean;
}

/** AGREEABLE・B_DASH・ARABESQUE など、WordPress のお知らせ一覧に日ごとのスレッドがあり、コメントが来店予告になる掲示板の取得と解析を作る。 */
export function createDailyThreadBbs(options: DailyThreadBbsOptions) {
  return {
    fetch: (url: URL, access: AccessBbs, range: AnalysisRange, now = new Date()) =>
      fetchThreads(options, url, access, range, now),
    parse: (html: string, excludedAuthors: readonly string[], range: AnalysisRange = {}) =>
      parseThread(options, html, excludedAuthors, range),
  };
}

/** スレッドのURL（`/topics/<番号>/`）から番号を返す。 */
export const threadNo = (url: string | undefined) => parseInternalNo(url?.match(/\/(\d+)\/?$/)?.[1]);

/** タイトルに開催日を書く掲示板の、一覧の記事のセレクター。 */
export const titledNoticeItems = '#list-topics > li';

/**
 * 「1月2日（土）のB-DASH！！」のように、タイトルに開催日を書く掲示板のスレッドの読み方を作る。
 * title は、スレッドのページのタイトルのセレクター。
 */
export const titledThreads = (title: string): Pick<DailyThreadBbsOptions, 'readThreads' | 'readThreadDate'> => ({
  /** 日付のないお知らせは除く。一覧には年がないため、現在に最も近い年とする。 */
  readThreads: ($, now) =>
    $(titledNoticeItems)
      .toArray()
      .flatMap(element => {
        const thread = $(element);
        const visitDate = parseEventDate(thread.children('.h4').text(), now);
        return visitDate ? [{ internalNo: threadNo(thread.find('a').attr('href')), visitDate }] : [];
      }),
  /**
   * 「2027/01/01 金曜日のご来店予告」の見出しは公開日で、休業日の後は開催日と違うことがあるため、
   * タイトルの日付の年を決めるためだけに使う。
   */
  readThreadDate: $ => {
    const published = $('.single-topics-notice-list h2')
      .text()
      .match(/\d{4}\/\d{2}\/\d{2}/)?.[0]
      .replaceAll('/', '-');
    return published ? parseEventDate($(title).text(), new Date(published)) : null;
  },
});

/**
 * 取得日付のスレッド、省略した場合は今日と前日（5:00区切り）のスレッドを開き、コメントのあるページを返す。
 * 次の日のスレッドは5:00より前に作られるため、取得日付を省略した場合は、次の日のスレッドがあればそれも開く。
 */
async function fetchThreads(
  { readThreads, noticeItems, pageLinks }: DailyThreadBbsOptions,
  url: URL,
  access: AccessBbs,
  { targetDate }: AnalysisRange,
  now: Date,
): Promise<string[]> {
  const today = businessDate(now);
  const oldestDate = targetDate ?? addDays(today, -1);

  const top = loadBbsHtml(await access(url.href));
  const lastPage = lastPageNo(top, pageLinks);
  const threads = readThreads(top, now);
  if (!threads.length) {
    if (noticeItems && top(noticeItems).length) return [];
    throw new Error('掲示板のスレッドが取得できません。');
  }
  // 一覧は新しい順に並ぶため、対象の最も古い日付のスレッドに届くまで古いページをめくる。
  for (let page = 2; page <= lastPage && threads.at(-1)!.visitDate > oldestDate; page++) {
    const older = readThreads(loadBbsHtml(await access(childPageUrl(url, `page/${page}/`))), now);
    if (!older.length) break;
    threads.push(...older);
  }

  const pages: string[] = [];
  for (const [index, { internalNo, visitDate }] of threads.entries()) {
    // 次のスレッドができるまでは、休業日などで日付が過ぎても同じスレッドに書き込まれる。
    const nextDate = threads[index - 1]?.visitDate;
    const isOpen = targetDate
      ? visitDate === targetDate
      : visitDate <= addDays(today, 1) && (!nextDate || oldestDate < nextDate);
    if (isOpen) {
      // コメントは全件がスレッドのページに表示される。
      pages.push(await access(childPageUrl(url, `${internalNo}/`)));
    }
  }
  return pages;
}

/**
 * 日ごとのスレッドをイベントとして、その日付と来店予告を表示順に返す。
 * 来店日は、laterVisit の対象になる後の日の来店予告を除き、スレッドの日付に統一する。
 * 取得日付はスレッドを選ぶときに使い、投稿日時では絞り込まない。
 * 店舗の投稿は、除外投稿者名の設定にかかわらず対象外とする。
 */
function parseThread(
  { readThreadDate, commentList, staffName, copiedMark, laterVisit, skipsSavedNos }: DailyThreadBbsOptions,
  html: string,
  excludedAuthors: readonly string[],
  { latestSavedNo }: AnalysisRange,
): ReplyBbs {
  const $ = loadBbsHtml(html);
  const comments = $(commentList);
  if (!comments.length) throw new Error('掲示板のコメント欄が取得できません。');
  const eventNo = threadNo($('link[rel="canonical"]').attr('href'));
  const eventDate = readThreadDate($);
  if (!isCalendarDate(eventDate)) throw new Error('掲示板のスレッドの日付が取得できません。');
  const posts: ReplyBbs['posts'] = [];
  // 来店予告への返信（.children の中）は店舗のお礼のため、直下のコメントだけを対象とする。
  for (const element of comments.children('li.comment')) {
    const comment = $(element);
    // byuser は、ログインして投稿した店舗のコメントに付く。
    if (comment.hasClass('byuser')) continue;
    const body = comment.children('.comment-body');
    // 承認待ちのコメントは、まだ公開されていない。
    if (body.children('.comment-awaiting-moderation').length) continue;
    const fullName = body.find('.comment-author .fn').text().trim();
    const name = copiedMark ? fullName.replace(copiedMark, '') : fullName;
    const authorName = eligibleAuthor(name, excludedAuthors);
    if (!authorName || authorName === staffName) continue;

    const internalNo = parseInternalNo(comment.attr('id')?.replace(/^comment-/, ''));
    const postedAt = parsePostedAt(body.find('.comment-meta').text());
    if (skipsSavedNos && latestSavedNo && !isNewerNo(internalNo, latestSavedNo)) continue;

    const well = body.children('.well');
    if (!well.length) throw new Error('掲示板の本文が取得できません。');
    // 本文の改行は br にならず、入力されたまま入っている。
    const content = well.text().replace(/\r\n?/g, '\n').trim();
    const isLater = isForLaterDate(content, postedAt, eventDate);
    if (isLater && laterVisit === 'exclude') continue;
    posts.push({
      internalNo,
      postedAt,
      authorName,
      // 掲示板に性別の欄はないため、投稿者名の記号で判定する。
      authorType: parseAuthorSymbol(authorName),
      // 掲示板にタイトルはない。
      title: '',
      content,
      eventNo: isLater ? null : eventNo,
    });
  }
  return { events: [{ internalNo: eventNo, visitDate: eventDate }], posts };
}

/** 本文に書かれた来店日が、スレッドの日付より後かを返す。記載がなければ、日付が過ぎてからの投稿でも false を返す。 */
function isForLaterDate(content: string, postedAt: Date | null, eventDate: string): boolean {
  if (!postedAt) return false;
  const visit = readVisitDate({ title: '', content }, { postedAt, createdAt: postedAt, eventDate: null });
  return !!visit && visit.visitDate > eventDate && visit.visitDate > businessDate(postedAt);
}

/** 「2026年12月30日 23:57:46」か「2027年1月2日 11:04 PM」の形式の日本時間を読む。秒がない場合は0秒とする。 */
function parsePostedAt(text: string): Date | null {
  const match = text.match(/^\s*(\d{4})年(\d{1,2})月(\d{1,2})日\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([AP])M)?\s*$/);
  if (!match) return null;
  const [, year, month, day, hour, minute, second, half] = match;
  // 12時間表記では、0時台と12時台をそれぞれ「12:05 AM」「12:05 PM」と書く。
  const hour24 = half ? String((+hour % 12) + (half === 'P' ? 12 : 0)) : hour;
  return japanTime(year, month, day, hour24, minute, second);
}
