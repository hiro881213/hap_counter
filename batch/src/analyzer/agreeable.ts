import type { CheerioAPI } from 'cheerio/slim';
import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate, dayMs, isCalendarDate } from '../shared/business-date.ts';
import { childPageUrl, lastPageNo, loadBbsHtml } from './html-page.ts';
import { eligibleAuthor, isInRange, japanTime, parseAuthorSymbol, parseInternalNo } from './post-fields.ts';

/**
 * 店舗は朝に新しいスレッドを作り、前日までに届いた当日の来店予告を、投稿者名にこの印を付けて書き写す。
 * 元の投稿が前日までのスレッドにあり、両方を保存すると来店を二重に数えるため、写しは対象外とする。
 */
const copiedNotice = /来店予告済み?\s*$/;

/** 「12月30日（水）のアグリーアブル！！」のような日ごとのスレッド。 */
interface Thread {
  no: string;
  /** スレッドの日付（YYYY-MM-DD）。 */
  date: string;
}

const previousDate = (date: string) => new Date(Date.parse(date) - dayMs).toISOString().slice(0, 10);

/**
 * 取得日付、省略した場合は今日と前日（5:00区切り）の投稿があるスレッドを開き、コメントのあるページを返す。
 * スレッドは5:00より前に作られるため、前の日の投稿は、その日と次の日のスレッドに分かれることがある。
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
    if (previousDate(date) <= to && (!nextDate || from < nextDate)) {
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
 * スレッドへの来店予告を表示順に返す。取得日付や登録済みの投稿Noを指定した場合は、その範囲の投稿だけを返す。
 * 店舗の投稿と、店舗が書き写した来店予告は、除外投稿者名の設定にかかわらず対象外とする。
 */
export function parseAgreeable(html: string, excludedAuthors: readonly string[], range: AnalysisRange = {}): BbsPost[] {
  const $ = loadBbsHtml(html);
  const comments = $('.comment-list');
  if (!comments.length) throw new Error('掲示板のコメント欄が取得できません。');
  const posts: BbsPost[] = [];
  // 来店予告への返信（.children の中）は店舗のお礼のため、直下のコメントだけを対象とする。
  for (const element of comments.children('li.comment')) {
    const comment = $(element);
    // byuser は、ログインして投稿した店舗のコメントに付く。
    if (comment.hasClass('byuser')) continue;
    const body = comment.children('.comment-body');
    const authorName = eligibleAuthor(body.find('.comment-author .fn').text().trim(), excludedAuthors);
    if (!authorName || copiedNotice.test(authorName)) continue;

    const internalNo = parseInternalNo(comment.attr('id')?.replace(/^comment-/, ''));
    const postedAt = parsePostedAt(body.find('.comment-meta').text());
    if (!isInRange({ internalNo, postedAt }, range)) continue;

    const content = body.children('.well');
    if (!content.length) throw new Error('掲示板の本文が取得できません。');
    posts.push({
      internalNo,
      postedAt,
      authorName,
      // 掲示板に性別の欄はないため、投稿者名の記号で判定する。
      authorType: parseAuthorSymbol(authorName),
      // 掲示板にタイトルはない。
      title: '',
      // 本文の改行は br にならず、入力されたまま入っている。
      content: content.text().replace(/\r\n?/g, '\n').trim(),
    });
  }
  return posts;
}

/** 「2026年12月30日 23:57:46」の形式の日本時間を読む。 */
function parsePostedAt(text: string): Date | null {
  const match = text.match(/^\s*(\d{4})年(\d{1,2})月(\d{1,2})日\s+(\d{1,2}):(\d{2}):(\d{2})\s*$/);
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match;
  return japanTime(year, month, day, hour, minute, second);
}
