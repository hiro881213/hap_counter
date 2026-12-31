import type { CheerioAPI } from 'cheerio/slim';
import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost, EventThread, ReplyBbs } from '../model/bbs-post.ts';
import { isCalendarDate } from '../shared/business-date.ts';
import { childPageUrl, lastPageNo, loadBbsHtml, paragraphsText } from './html-page.ts';
import { eligibleAuthor, isInRange, isNewerNo, japanTime, parseGender, parseInternalNo } from './post-fields.ts';

/** 店舗の投稿者名。 */
const staffName = 'FILT';
/** 投稿者名が未入力の返信に使う名前。 */
const anonymousName = '名無し';

type Element = ReturnType<CheerioAPI>;

/** 「1月3日(日)来店予告」のような来店日ごとのスレッド。 */
interface Thread extends EventThread {
  replies: Element[];
}

/**
 * 来店日の新しい順に並ぶ「過去のBBS」（今後の来店日のスレッドも含む）を、範囲の返信がなくなるまで順に取得する。
 * 掲示板URLのページには今日以降のスレッドしかなく、前回の解析から営業終了までに付いた返信を取りこぼすため使わない。
 * 範囲を省略した場合と、登録済みの投稿がない場合は、最初のページだけを取得する。
 */
export async function fetchFilt(url: URL, access: AccessBbs, range: AnalysisRange): Promise<string[]> {
  const { targetDate, latestSavedNo } = range;
  const pages: string[] = [];
  let lastPage = 1;
  for (let page = 1; page <= lastPage; page++) {
    const html = await access(childPageUrl(url, page === 1 ? '?archive=1' : `page/${page}/?archive=1`));
    const $ = loadBbsHtml(html);
    const threads = readThreads($);
    if (page === 1) lastPage = lastPageNo($, '.bbs-pagination .bbs-page');
    const oldest = threads.at(-1);
    if (!oldest) {
      if (page === 1) throw new Error('掲示板のスレッドが取得できません。');
      break;
    }
    if (!targetDate || threads.some(({ replies }) => replies.some(reply => isInRange(readInfo(reply), range)))) {
      pages.push(html);
    }
    if (targetDate) {
      // 来店日が過ぎたスレッドには返信が付かないため、取得日付より前の来店日が現れたら終わる。
      if (oldest.visitDate < targetDate) break;
    } else if (!latestSavedNo || !oldest.replies.some(reply => isNewerNo(readInfo(reply).internalNo, latestSavedNo))) {
      break;
    }
  }
  return pages;
}

function readThreads($: CheerioAPI): Thread[] {
  return $('.bbs-list > article.bbs-item')
    .toArray()
    .map(element => {
      const thread = $(element);
      const visitDate = thread.attr('data-visit-date');
      if (!isCalendarDate(visitDate)) throw new Error('掲示板のスレッドの来店日が取得できません。');
      return {
        internalNo: parseInternalNo(thread.attr('id')?.match(/^bbs-(\d+)$/)?.[1]),
        visitDate,
        replies: thread
          .find('.bbs-preview__row')
          .toArray()
          .map(reply => $(reply)),
      };
    });
}

/** 投稿Noと、「2026/12/28(月) 07:51」の形式の日本時間を読む。 */
function readInfo(reply: Element): Pick<BbsPost, 'internalNo' | 'postedAt'> {
  const internalNo = parseInternalNo(reply.attr('id')?.match(/^bbs-reply-(\d+)$/)?.[1]);
  const match = reply
    .find('.bbs-preview__date')
    .text()
    .match(/(\d{4})\/(\d{2})\/(\d{2})\([^)]*\)\s*(\d{2}):(\d{2})(?!\d)/);
  return { internalNo, postedAt: match && japanTime(match[1], match[2], match[3], match[4], match[5]) };
}

/**
 * 来店日ごとのスレッドをイベントとして、スレッドへの返信（来店予告）と一緒に表示順に返す。
 * 取得日付を指定した場合は、その日に投稿された返信だけを返す。登録済みの投稿は保存時に除くため、投稿Noでは絞り込まない。
 * 店舗の返信は、除外投稿者名の設定にかかわらず対象外とする。
 */
export function parseFilt(
  html: string,
  excludedAuthors: readonly string[],
  { targetDate }: AnalysisRange = {},
): ReplyBbs {
  const $ = loadBbsHtml(html);
  const result: ReplyBbs = { events: [], posts: [] };
  for (const { internalNo: eventNo, visitDate, replies } of readThreads($)) {
    result.events.push({ internalNo: eventNo, visitDate });
    for (const reply of replies) {
      const info = readInfo(reply);
      if (!isInRange(info, { targetDate })) continue;
      // 「投稿者：もも（女性）」の形式。投稿者名にも括弧が使われるため、最後の括弧を性別として読む。
      const author = reply
        .find('.bbs-preview__author')
        .text()
        .trim()
        .match(/^投稿者：(.*)（([^（）]*)）$/s);
      if (!author) throw new Error('掲示板の投稿者名が取得できません。');
      const authorName = eligibleAuthor(author[1].trim() || anonymousName, excludedAuthors);
      if (!authorName || authorName === staffName) continue;

      const body = reply.find('.bbs-preview__body');
      if (!body.length) throw new Error('掲示板の本文が取得できません。');
      // 本文の後に付く「特典提示」のリンクは、投稿の内容ではない。
      body.find('.filt-bbs-present-link').remove();
      result.posts.push({
        ...info,
        authorName,
        authorType: parseGender(author[2]),
        // 返信にタイトルはない。
        title: '',
        content: paragraphsText($, body),
        eventNo,
      });
    }
  }
  return result;
}
