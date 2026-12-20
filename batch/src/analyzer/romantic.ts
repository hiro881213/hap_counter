import type { CheerioAPI } from 'cheerio/slim';
import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { loadBbsHtml, paragraphsText } from './html-page.ts';
import { fetchPagesOfDate, fetchPagesUntil, summarizePosts, type PagedBbs, type PageSummary } from './paging.ts';
import { eligibleAuthor, isInRange, japanTime, parseInternalNo } from './post-fields.ts';

/** 1ページは15件（店舗の返信を含む）で、1日に3ページほど増えるため、日数の差から探し始めるページの見当をつける。 */
const pagesPerDay = 3;

/** 0 を最新とするページ番号から、そのページのURL（`page/<番号>/`、最新が 1）を返す。 */
export function romanticPageUrl(url: URL, page: number): string {
  // 最新のページは、登録された掲示板URLをそのまま取得する。
  if (!page) return url.href;
  const base = new URL(url);
  base.search = '';
  base.hash = '';
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  return new URL(`page/${page + 1}/`, base).href;
}

/**
 * 取得日付を指定した場合はその日の投稿があるページ、登録済みの最大の投稿Noを指定した場合はそれに届くまでのページ、
 * どちらもない場合は最新のページを返す。取得中に新しい投稿が増えるとページがずれるため、同じ投稿が重複することがある。
 */
export async function fetchRomantic(url: URL, access: AccessBbs, { targetDate, latestSavedNo }: AnalysisRange) {
  const bbs: PagedBbs = {
    firstPage: 0,
    fetchPage: page => access(romanticPageUrl(url, page)),
    summarize: pageInfo,
  };
  if (latestSavedNo) return fetchPagesUntil(bbs, latestSavedNo);
  const latest = await bbs.fetchPage(bbs.firstPage);
  return targetDate ? fetchPagesOfDate(bbs, latest, targetDate, pagesPerDay) : [latest];
}

/** 投稿（bbPress の返信）を表示順に返す。先頭の掲示板の説明（トピック）は含まない。 */
const replies = ($: CheerioAPI) => $('.bbp-replies div.reply');

type Reply = ReturnType<CheerioAPI>;

/** 除外する投稿者や店舗の返信も含め、ページ内の全投稿の番号と日付を返す。投稿のないページは掲示板の最後より後とみなす。 */
function pageInfo(html: string): PageSummary {
  const $ = loadBbsHtml(html);
  return summarizePosts(
    replies($)
      .toArray()
      .map(element => readReplyInfo($(element))),
    lastPage($),
  );
}

/** ページ送りの最大の番号から、0 を最新とする最後のページ番号を返す。ページ送りがない場合は 1 ページだけとみなす。 */
function lastPage($: CheerioAPI): number {
  const pageNos = $('.orig-pagination .page-numbers')
    .toArray()
    .map(element => Number($(element).text().replace(/,/g, '').trim()))
    .filter(pageNo => Number.isSafeInteger(pageNo) && pageNo > 0);
  return pageNos.length ? Math.max(...pageNos) - 1 : 0;
}

/**
 * 投稿Noは WordPress の投稿ID（`post-<番号>`）とする。
 * 画面の「No.」は新しい投稿ほど大きくなるとは限らず、重複もあるため使わない。
 */
function readReplyInfo(reply: Reply): Pick<BbsPost, 'internalNo' | 'postedAt'> {
  const internalNo = parseInternalNo(reply.attr('class')?.match(/(?:^|\s)post-(\d+)(?:\s|$)/)?.[1]);
  return { internalNo, postedAt: parsePostedAt(reply.find('.bbp-reply-post-date').first().text()) };
}

/**
 * ページ内の投稿を表示順に返す。取得日付や登録済みの投稿Noを指定した場合は、その範囲の投稿だけを返す。
 * 管理者用のアイコンの投稿（店舗の返信）は、除外投稿者名の設定にかかわらず対象外とする。
 */
export function parseRomantic(html: string, excludedAuthors: readonly string[], range: AnalysisRange = {}): BbsPost[] {
  const $ = loadBbsHtml(html);
  const posts: BbsPost[] = [];
  for (const element of replies($)) {
    const reply = $(element);
    const content = reply.find('.bbp-reply-content').first();
    const authorType = parseIcon(content.find('img.orig-img').first().attr('src'));
    if (!authorType) continue;
    const authorName = eligibleAuthor(content.find('.bbp-author-name').first().text().trim(), excludedAuthors);
    if (!authorName) continue;

    const { internalNo, postedAt } = readReplyInfo(reply);
    if (!isInRange({ internalNo, postedAt }, range)) continue;

    const paragraphs = content.children('span[style]').first().children('p');
    if (!paragraphs.length) throw new Error('掲示板の本文が取得できません。');
    posts.push({
      internalNo,
      authorName,
      authorType,
      postedAt,
      title: content.children('.orig-title').first().text().trim(),
      content: paragraphsText($, paragraphs),
    });
  }
  return posts;
}

/** 性別のアイコンの画像から投稿者タイプを返す。管理者用のアイコンは undefined を返す。 */
function parseIcon(src: string | undefined): BbsPost['authorType'] | undefined {
  const file = decodeURIComponent(src?.split(/[?#]/)[0]?.split('/').pop() ?? '');
  switch (file) {
    case 'otoko.jpg':
      return 'MAN';
    case 'onna.jpg':
      return 'WOMAN';
    case 'couple.jpg':
      return 'CAPPLE';
    case 'アイコン.png':
    case 'kanri.jpg':
      return undefined;
    default:
      return 'OTHER';
  }
}

/** 「2026/12/20(日) 21:03」の形式の日本時間を読む。 */
function parsePostedAt(text: string): Date | null {
  const match = text.match(/^\s*(\d{4})\/(\d{1,2})\/(\d{1,2})(?:\s*\([^)]*\))?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*$/);
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match;
  return japanTime(year, month, day, hour, minute, second);
}
