import { load, type CheerioAPI } from 'cheerio/slim';
import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate } from '../shared/business-date.ts';
import { fetchPagesOfDate, fetchPagesUntil, type PagedBbs, type PageSummary } from './paging.ts';
import { eligibleAuthor, isInRange, japanTime, parseGender, parseInternalNo } from './post-fields.ts';

/** 1ページは15件の投稿と店舗の返信で、1日に2ページほど増えるため、日数の差から探し始めるページの見当をつける。 */
const pagesPerDay = 2;
/** 本文の br を、原文の改行と区別して残すための目印。 */
const lineBreak = '\u0000';

/** 掲示板のページ番号（1 が最古）から、そのページのURLを返す。 */
export function dearsPageUrl(url: URL, pageNo: number): string {
  const base = new URL(url);
  base.search = '';
  base.hash = '';
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  return new URL(`comment-page-${pageNo}/`, base).href;
}

/**
 * 取得日付を指定した場合はその日の投稿があるページ、登録済みの最大の投稿Noを指定した場合はそれに届くまでのページ、
 * どちらもない場合は最新のページを返す。
 * 掲示板のページ番号は最古の 1 から振られ、掲示板URLは最大の番号（最新）のページを表示するため、
 * 最新のページの番号を読み取ってから、番号を1ずつ減らして古いページをめくる。
 */
export async function fetchDears(url: URL, access: AccessBbs, { targetDate, latestSavedNo }: AnalysisRange) {
  const latest = await access(url.href);
  const latestPageNo = currentPageNo(loadPage(latest));
  const bbs: PagedBbs = {
    firstPage: 0,
    // 0 を最新とする順番を、掲示板のページ番号に読み替える。
    fetchPage: page => (page ? access(dearsPageUrl(url, latestPageNo - page)) : Promise.resolve(latest)),
    summarize: html => pageInfo(html, latestPageNo - 1),
  };
  if (latestSavedNo) return fetchPagesUntil(bbs, latestSavedNo);
  return targetDate ? fetchPagesOfDate(bbs, latest, targetDate, pagesPerDay) : [latest];
}

/** 表示中のページ番号を返す。ページが1つだけでページ送りがない場合は 1 とする。 */
function currentPageNo($: CheerioAPI): number {
  const current = $('.pagination .page-numbers.current').first();
  if (!current.length) return 1;
  const pageNo = Number(current.text().trim());
  if (!Number.isSafeInteger(pageNo) || pageNo < 1) throw new Error('掲示板のページ番号が取得できません。');
  return pageNo;
}

/** 除外する投稿者や返信も含め、ページ内の全投稿の番号と日付を返す。投稿のないページは掲示板の最後より後とみなす。 */
function pageInfo(html: string, lastPage: number): PageSummary {
  const $ = loadPage(html);
  const internalNos: string[] = [];
  const dates: string[] = [];
  for (const element of articles($)) {
    const { internalNo, postedAt } = readArticleInfo($(element));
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

/** 投稿と、その下の ul.children にある返信を表示順に返す。 */
const articles = ($: CheerioAPI) => $('.comments-content div.bbs-box');

type Article = ReturnType<CheerioAPI>;

function readArticleInfo(article: Article): Pick<BbsPost, 'internalNo' | 'postedAt'> {
  const internalNo = parseInternalNo(article.attr('id')?.replace(/^comment-/, ''));
  return { internalNo, postedAt: parsePostedAt(article.find('.bbs-header .data').first().text()) };
}

/** ページ内の投稿を表示順に返す。取得日付や登録済みの投稿Noを指定した場合は、その範囲の投稿だけを返す。 */
export function parseDears(html: string, excludedAuthors: readonly string[], range: AnalysisRange = {}): BbsPost[] {
  const $ = loadPage(html);
  const posts: BbsPost[] = [];
  for (const element of articles($)) {
    const article = $(element);
    const authorName = eligibleAuthor(article.find('.bbs-header .author').first().text().trim(), excludedAuthors);
    if (!authorName) continue;

    const { internalNo, postedAt } = readArticleInfo(article);
    if (!isInRange({ internalNo, postedAt }, range)) continue;

    const paragraphs = article.find('.bbs_table').first().children('p');
    if (!paragraphs.length) throw new Error('掲示板の本文が取得できません。');
    // 改行は br で表され、原文の改行は br の後の整形にすぎないため除く。
    paragraphs.find('br').replaceWith(lineBreak);
    posts.push({
      internalNo,
      authorName,
      authorType: parseGender(article.find('.bbs-header .gender .comment-type').first().text().trim()),
      postedAt,
      // 掲示板にタイトルはない。
      title: '',
      content: paragraphs
        .toArray()
        .map(p =>
          $(p)
            .text()
            .replace(/\s*\n\s*/g, '')
            .replaceAll(lineBreak, '\n')
            .trim(),
        )
        .join('\n'),
    });
  }
  return posts;
}

/** 「2026.12.19 23:16」の形式の日本時間を読む。 */
function parsePostedAt(text: string): Date | null {
  const match = text.match(/^\s*(\d{4})\.(\d{1,2})\.(\d{1,2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*$/);
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match;
  return japanTime(year, month, day, hour, minute, second);
}
