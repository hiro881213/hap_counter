import type { CheerioAPI } from 'cheerio/slim';
import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { ReplyBbs } from '../model/bbs-post.ts';
import { businessDate, dayMs, isCalendarDate } from '../shared/business-date.ts';
import { childPageUrl, lastPageNo, loadBbsHtml } from './html-page.ts';
import { eligibleAuthor, isNewerNo, japanTime, parseAuthorSymbol, parseInternalNo } from './post-fields.ts';
import { readVisitDate } from './visit-date.ts';

/** 店舗が前日までに届いた当日の来店予告を、当日のスレッドに書き写すときに、投稿者名の後に付ける印。 */
const copiedMark = /\s*来店予告済み?$/;

/** 「12月30日（水）のアグリーアブル！！」のような日ごとのスレッド。 */
interface Thread {
  no: string;
  /** スレッドの日付（YYYY-MM-DD）。 */
  date: string;
}

const previousDate = (date: string) => new Date(Date.parse(date) - dayMs).toISOString().slice(0, 10);

/**
 * 取得日付のスレッド、省略した場合は今日と前日（5:00区切り）のスレッドを開き、コメントのあるページを返す。
 * 次の日のスレッドは5:00より前に作られるため、取得日付を省略した場合は、次の日のスレッドがあればそれも開く。
 */
export async function fetchAgreeable(
  url: URL,
  access: AccessBbs,
  { targetDate }: AnalysisRange,
  now = new Date(),
): Promise<string[]> {
  const to = targetDate ?? businessDate(now);
  const from = targetDate ?? previousDate(to);

  const top = loadBbsHtml(await access(url.href));
  const lastPage = lastPageNo(top, '.pagination .page-numbers');
  const threads = readThreads(top);
  if (!threads.length) throw new Error('掲示板のスレッドが取得できません。');
  // 一覧は新しい順に並ぶため、from のスレッドに届くまで古いページをめくる。
  for (let page = 2; page <= lastPage && threads.at(-1)!.date > from; page++) {
    const older = readThreads(loadBbsHtml(await access(childPageUrl(url, `page/${page}/`))));
    if (!older.length) break;
    threads.push(...older);
  }

  const pages: string[] = [];
  for (const [index, { no, date }] of threads.entries()) {
    // 次のスレッドができるまでは、休業日などで日付が過ぎても同じスレッドに書き込まれる。
    const nextDate = threads[index - 1]?.date;
    const isOpen = targetDate ? date === targetDate : previousDate(date) <= to && (!nextDate || from < nextDate);
    if (isOpen) {
      // コメントは全件がスレッドのページに表示される。
      pages.push(await access(childPageUrl(url, `${no}/`)));
    }
  }
  return pages;
}

function readThreads($: CheerioAPI): Thread[] {
  return $('.postlist > li')
    .toArray()
    .map(element => {
      const thread = $(element);
      const no = parseInternalNo(
        thread
          .find('.postlist-txt > a')
          .attr('href')
          ?.match(/\/(\d+)\/?$/)?.[1],
      );
      const date = thread.find('.postlist-date time').attr('datetime');
      if (!isCalendarDate(date)) throw new Error('掲示板のスレッドの日付が取得できません。');
      return { no, date };
    });
}

/**
 * 日ごとのスレッドをイベントとして、その日付と来店予告を表示順に返す。来店日は、スレッドの日付に統一する。
 * 「明日行きます」のような後の日の来店予告は、店舗がその日のスレッドに書き写すため、二重に数えないよう
 * 書き写された投稿だけを対象とする。取得日付はスレッドを選ぶときに使い、投稿日時では絞り込まない。
 *店舗の投稿は、除外投稿者名の設定にかかわらず対象外とする。
 */
export function parseAgreeable(
  html: string,
  excludedAuthors: readonly string[],
  { latestSavedNo }: AnalysisRange = {},
): ReplyBbs {
  const $ = loadBbsHtml(html);
  const comments = $('.comment-list');
  if (!comments.length) throw new Error('掲示板のコメント欄が取得できません。');
  const event = readEvent($);
  const posts: ReplyBbs['posts'] = [];
  // 来店予告への返信（.children の中）は店舗のお礼のため、直下のコメントだけを対象とする。
  for (const element of comments.children('li.comment')) {
    const comment = $(element);
    // byuser は、ログインして投稿した店舗のコメントに付く。
    if (comment.hasClass('byuser')) continue;
    const body = comment.children('.comment-body');
    const name = body.find('.comment-author .fn').text().trim().replace(copiedMark, '');
    const authorName = eligibleAuthor(name, excludedAuthors);
    if (!authorName) continue;

    const internalNo = parseInternalNo(comment.attr('id')?.replace(/^comment-/, ''));
    const postedAt = parsePostedAt(body.find('.comment-meta').text());
    if (latestSavedNo && !isNewerNo(internalNo, latestSavedNo)) continue;

    const well = body.children('.well');
    if (!well.length) throw new Error('掲示板の本文が取得できません。');
    // 本文の改行は br にならず、入力されたまま入っている。
    const content = well.text().replace(/\r\n?/g, '\n').trim();
    if (isForLaterDate(content, postedAt, event.visitDate)) continue;
    posts.push({
      internalNo,
      postedAt,
      authorName,
      // 掲示板に性別の欄はないため、投稿者名の記号で判定する。
      authorType: parseAuthorSymbol(authorName),
      // 掲示板にタイトルはない。
      title: '',
      content,
      eventNo: event.internalNo,
    });
  }
  return { events: [event], posts };
}

/** スレッドの番号と、「2026年12月30日(水)のご来店予告」の見出しの日付を返す。 */
function readEvent($: CheerioAPI): ReplyBbs['events'][number] {
  const internalNo = parseInternalNo(
    $('link[rel="canonical"]')
      .attr('href')
      ?.match(/\/(\d+)\/?$/)?.[1],
  );
  const [, year, month, day] =
    $('.comment .pagesubttl')
      .text()
      .match(/(\d{4})年(\d{1,2})月(\d{1,2})日/) ?? [];
  const visitDate = `${year}-${month?.padStart(2, '0')}-${day?.padStart(2, '0')}`;
  if (!isCalendarDate(visitDate)) throw new Error('掲示板のスレッドの日付が取得できません。');
  return { internalNo, visitDate };
}

/** 本文に書かれた来店日が、スレッドの日付より後かを返す。記載がなければ、日付が過ぎてからの投稿でも false を返す。 */
function isForLaterDate(content: string, postedAt: Date | null, eventDate: string): boolean {
  if (!postedAt) return false;
  const visit = readVisitDate({ title: '', content }, { postedAt, createdAt: postedAt, eventDate: null });
  return !!visit && visit.visitDate > eventDate && visit.visitDate > businessDate(postedAt);
}

/** 「2026年12月30日 23:57:46」の形式の日本時間を読む。 */
function parsePostedAt(text: string): Date | null {
  const match = text.match(/^\s*(\d{4})年(\d{1,2})月(\d{1,2})日\s+(\d{1,2}):(\d{2}):(\d{2})\s*$/);
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match;
  return japanTime(year, month, day, hour, minute, second);
}
