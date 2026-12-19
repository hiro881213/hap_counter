import { load, type CheerioAPI } from 'cheerio/slim';
import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate } from '../shared/business-date.ts';
import { fetchPagesOfDate, fetchPagesUntil, type PagedBbs, type PageSummary } from './paging.ts';
import { eligibleAuthor, isInRange, parseInternalNo } from './post-fields.ts';

/** 1ページの投稿数。`pg` には表示を始める投稿の位置を指定する。 */
const postsPerPage = 10;
/** 掲示板は新しい順に最大1万件（`pg=9990`）までしか表示しない。 */
const lastPage = 999;
/** 1日の投稿は40〜50件ほどのため、日数の差から探し始めるページの見当をつける。 */
const pagesPerDay = 4;

/** 0 を最新とするページ番号から、そのページのURLを返す。 */
export function redDragonHontenPageUrl(url: URL, page: number): string {
  // 最新のページは、登録された掲示板URLをそのまま取得する。
  if (!page) return url.href;
  const pageUrl = new URL(url);
  pageUrl.searchParams.set('pg', String(page * postsPerPage));
  pageUrl.searchParams.set('bbs', '0');
  return pageUrl.href;
}

/**
 * 取得日付を指定した場合はその日の投稿があるページ、登録済みの最大の投稿Noを指定した場合はそれに届くまでのページ、
 * どちらもない場合は最新のページを返す。取得中に新しい投稿が増えるとページがずれるため、同じ投稿が重複することがある。
 */
export async function fetchRedDragonHonten(
  url: URL,
  access: AccessBbs,
  { targetDate, latestSavedNo }: AnalysisRange,
): Promise<string[]> {
  const bbs: PagedBbs = {
    firstPage: 0,
    fetchPage: page => access(redDragonHontenPageUrl(url, page)),
    summarize: pageInfo,
  };
  if (latestSavedNo) return fetchPagesUntil(bbs, latestSavedNo);
  const latest = await bbs.fetchPage(bbs.firstPage);
  return targetDate ? fetchPagesOfDate(bbs, latest, targetDate, pagesPerDay) : [latest];
}

/** 除外する投稿者も含め、ページ内の全投稿の番号と日付を返す。投稿のないページは掲示板の最後より後とみなす。 */
function pageInfo(html: string): PageSummary {
  const $ = loadPage(html);
  const internalNos: string[] = [];
  const dates: string[] = [];
  for (const element of $('div.art')) {
    const { internalNo, postedAt } = readArticleInfo($, $(element));
    internalNos.push(internalNo);
    if (postedAt) dates.push(businessDate(postedAt));
  }
  return { internalNos, dates: dates.sort(), lastPage: internalNos.length ? lastPage : -1 };
}

function loadPage(html: string): CheerioAPI {
  const $ = load(html);
  const root = $.root();
  if (!root.children().length && !root.text().trim()) {
    throw new Error('掲示板のHTMLが空です。');
  }
  return $;
}

type Article = ReturnType<CheerioAPI>;

function readArticleInfo($: CheerioAPI, article: Article): Pick<BbsPost, 'internalNo' | 'postedAt'> {
  const info = article.find('div.art-info').first();
  const internalNo = parseInternalNo(
    info
      .find('span.num')
      .first()
      .text()
      .trim()
      .replace(/^No\.?\s*/i, ''),
  );
  const timeNode = article.find('img[src="./cmn/time.png"]').first().get(0)?.nextSibling;
  return { internalNo, postedAt: parsePostedAt(timeNode ? $(timeNode).text() : '') };
}

/** ページ内の投稿を表示順に返す。取得日付や登録済みの投稿Noを指定した場合は、その範囲の投稿だけを返す。 */
export function parseRedDragonHonten(
  html: string,
  excludedAuthors: readonly string[],
  range: AnalysisRange = {},
): BbsPost[] {
  const $ = loadPage(html);
  const posts: BbsPost[] = [];
  for (const element of $('div.art')) {
    const article = $(element);
    const info = article.find('div.art-info').first();
    const authorName = eligibleAuthor(info.find('b').first().text().trim(), excludedAuthors);
    if (!authorName) continue;

    const { internalNo, postedAt } = readArticleInfo($, article);
    if (!isInRange({ internalNo, postedAt }, range)) continue;

    const title = article.children('strong').first();
    const body = article
      .find('> p > span[style]')
      .filter((_, span) => /(?:^|;)\s*color\s*:\s*[^;\s]/i.test($(span).attr('style') ?? ''))
      .first();
    if (!title.length || !body.length) throw new Error('掲示板のタイトルまたは本文が取得できません。');
    body.find('br').replaceWith('\n');
    const face = article.find('p img[src^="./cmn/face/"]').first();
    posts.push({
      internalNo,
      authorName,
      authorType: parseAuthorType(face.attr('src')),
      postedAt,
      title: title.text().trim(),
      content: body.text().trim(),
    });
  }
  return posts;
}

function parseAuthorType(src: string | undefined): BbsPost['authorType'] {
  switch (src) {
    case './cmn/face/capple.gif':
      return 'CAPPLE';
    case './cmn/face/otoko.gif':
      return 'MAN';
    case './cmn/face/onana.gif':
      return 'WOMAN';
    default:
      return 'OTHER';
  }
}

const japanOffsetMs = 9 * 60 * 60 * 1000;

function parsePostedAt(text: string): Date | null {
  const match = text.match(
    /^\s*(\d{4})\/(\d{1,2})\/(\d{1,2})(?:\([a-z]{3}\))?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?![\d:])/i,
  );
  if (!match) return null;
  const [, year, month, day, hour, minute, second = '00'] = match;
  const local = new Date(Date.UTC(+year, +month - 1, +day, +hour, +minute, +second));
  // Date.UTC が補正した存在しない日付は採用しない。
  if (local.getUTCMonth() !== +month - 1 || local.getUTCDate() !== +day || +hour > 23 || +minute > 59 || +second > 59) {
    return null;
  }
  return new Date(local.getTime() - japanOffsetMs);
}
