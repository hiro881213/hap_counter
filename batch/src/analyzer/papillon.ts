import type { CheerioAPI } from 'cheerio/slim';
import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate, businessDateRange } from '../shared/business-date.ts';
import { loadBbsHtml, paragraphsText } from './html-page.ts';
import { eligibleAuthor, isInRange, isNewerNo, japanTime, parseInternalNo } from './post-fields.ts';

/** 1 を最新とするページ番号から、そのページのURL（`?page=<番号>`）を返す。 */
export function papillonPageUrl(url: URL, page: number): string {
  // 最新のページは、登録された掲示板URLをそのまま取得する。
  if (page === 1) return url.href;
  const pageUrl = new URL(url);
  pageUrl.searchParams.set('page', String(page));
  return pageUrl.href;
}

/**
 * 取得日付を指定した場合はその日の投稿があるページ、登録済みの最大の投稿Noを指定した場合はそれに届くまでのページ、
 * どちらもない場合は最新のページを返す。
 *
 * 事前の来店予告は来店日の 0:00:00 の位置に並び、来店日になるまで表示されない。同じ日の0時台から4時台の投稿（前日の営業日）より
 * 後ろに並ぶため、日付が古くなったところではなく、その日の 0:00 より前の投稿が現れるところまで読む。
 * 掲示板には数日分（数ページ）の投稿しか残らないため、最新のページから順に取得する。
 */
export async function fetchPapillon(url: URL, access: AccessBbs, { targetDate, latestSavedNo }: AnalysisRange) {
  const pages: { html: string; dates: string[] }[] = [];
  // 投稿Noまでの解析では、登録済みの投稿が最初に現れた営業日とする。その日の予告が後から増えていても取りこぼさない。
  let oldestDate = targetDate;
  for (let page = 1, last = 1; page <= last; page++) {
    const html = await access(papillonPageUrl(url, page));
    const $ = loadBbsHtml(html);
    const posts = messages($)
      .toArray()
      .map(element => readMessageInfo($(element)));
    pages.push({ html, dates: posts.flatMap(({ postedAt }) => (postedAt ? [businessDate(postedAt)] : [])) });
    if (!posts.length || (!targetDate && !latestSavedNo)) break;

    if (latestSavedNo) {
      // 予告の投稿Noは表示される前に振られていて古いことがあるため、登録済みかどうかの判定には使わない。
      const saved = posts.find(({ internalNo, reserved }) => !reserved && !isNewerNo(internalNo, latestSavedNo));
      if (saved?.postedAt) oldestDate ??= businessDate(saved.postedAt);
    }
    if (posts.some(({ shownDate }) => shownDate && oldestDate && shownDate < oldestDate)) break;
    last = lastPage($);
  }
  return pages.filter(({ dates }) => !targetDate || dates.includes(targetDate)).map(({ html }) => html);
}

type Message = ReturnType<CheerioAPI>;

/** 来店予告を表示順に返す。店舗の返信（`reply-comment`）は含まない。 */
const messages = ($: CheerioAPI) => $('#message-content div.main-comment.message');

/** ページ送りの最大の番号を返す。ページ送りがない場合は 1 ページだけとみなす。 */
function lastPage($: CheerioAPI): number {
  const pageNos = $('.pagination .page-link')
    .toArray()
    .map(element => Number($(element).text().trim()))
    .filter(pageNo => Number.isSafeInteger(pageNo));
  return Math.max(1, ...pageNos);
}

interface MessageInfo extends Pick<BbsPost, 'internalNo' | 'postedAt'> {
  /** 掲示板に表示された日付（YYYY-MM-DD、0:00区切り）。日時が読めない場合は省略する。 */
  shownDate?: string;
  /** イベントページからの事前の来店予告かどうか。 */
  reserved: boolean;
}

/**
 * 投稿Noは `message<番号>` の番号とする。
 * 事前の来店予告は、投稿日時の代わりに来店日の 0:00:00 が入る。前日の営業日の投稿にならないよう、来店日の営業日の始まりを投稿日時とする。
 */
function readMessageInfo(message: Message): MessageInfo {
  const internalNo = parseInternalNo(message.attr('id')?.match(/^message(\d+)$/)?.[1]);
  const match = message.find('.name > span').last().text().trim().match(postedAtPattern);
  const postedAt = match && japanTime(match[1], match[2], match[3], match[4], match[5], match[6]);
  if (!postedAt) return { internalNo, postedAt: null, reserved: false };
  const [shownDate, time] = match[0].split(' ');
  const reserved = time === '00:00:00';
  return { internalNo, postedAt: reserved ? businessDateRange(shownDate).start : postedAt, shownDate, reserved };
}

/** 「2026-12-23 21:59:26」の形式の日本時間。 */
const postedAtPattern = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;

/**
 * ページ内の来店予告を表示順に返す。取得日付や登録済みの投稿Noを指定した場合は、その範囲の投稿だけを返す。
 * 事前の来店予告は、来店日に表示された時点で投稿Noが登録済みの最大の投稿Noより古いことがあるため、投稿Noでは絞り込まない。
 * 登録済みの投稿は保存時に除かれるため、二重には登録されない。
 */
export function parsePapillon(html: string, excludedAuthors: readonly string[], range: AnalysisRange = {}): BbsPost[] {
  const $ = loadBbsHtml(html);
  const posts: BbsPost[] = [];
  for (const element of messages($)) {
    const message = $(element);
    const { internalNo, postedAt, reserved } = readMessageInfo(message);
    if (!isInRange({ internalNo, postedAt }, reserved ? { targetDate: range.targetDate } : range)) continue;
    const authorName = eligibleAuthor(message.find('.user_name').first().text().trim(), excludedAuthors);
    if (!authorName) continue;

    const paragraphs = message.children('p');
    if (!paragraphs.length) throw new Error('掲示板の本文が取得できません。');
    posts.push({
      internalNo,
      authorName,
      authorType: parseIcon(message.find('.name img').first().attr('src')),
      postedAt,
      // 掲示板にタイトルはない。
      title: '',
      content: paragraphsText($, paragraphs),
    });
  }
  return posts;
}

/** 性別のアイコンの画像から投稿者タイプを返す。「秘密」（secret.png）は OTHER とする。 */
function parseIcon(src: string | undefined): BbsPost['authorType'] {
  switch (src?.split(/[?#]/)[0].split('/').pop()) {
    case 'man.png':
      return 'MAN';
    case 'woman.png':
      return 'WOMAN';
    case 'man_woman.png':
      return 'CAPPLE';
    default:
      return 'OTHER';
  }
}
