import type { CheerioAPI } from 'cheerio/slim';
import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { loadBbsHtml, paragraphsText } from './html-page.ts';
import { fetchPagesOfDate, fetchPagesUntil, summarizePosts, type PagedBbs, type PageSummary } from './paging.ts';
import { eligibleAuthor, isInRange, japanTime, parseGender, parseInternalNo } from './post-fields.ts';

/** 1ページは10件で、1日に6ページほど増えるため、日数の差から探し始めるページの見当をつける。 */
const pagesPerDay = 6;

/**
 * 1 を最新とするページ番号から、そのページのURL（`?page=<番号>`）を返す。
 * 掲示板は `month` を見ずに全期間の投稿を表示するため、登録された掲示板URLの `month` は変えずに残す。
 */
export function madonnaPageUrl(url: URL, page: number): string {
  const pageUrl = new URL(url);
  pageUrl.searchParams.set('page', String(page));
  return pageUrl.href;
}

/**
 * 取得日付を指定した場合はその日の投稿があるページ、登録済みの最大の投稿Noを指定した場合はそれに届くまでのページ、
 * どちらもない場合は最新のページを返す。取得中に新しい投稿が増えるとページがずれるため、同じ投稿が重複することがある。
 */
export async function fetchMadonna(url: URL, access: AccessBbs, { targetDate, latestSavedNo }: AnalysisRange) {
  const bbs: PagedBbs = {
    firstPage: 1,
    fetchPage: page => access(madonnaPageUrl(url, page)),
    summarize: pageInfo,
  };
  if (latestSavedNo) return fetchPagesUntil(bbs, latestSavedNo);
  const latest = await bbs.fetchPage(bbs.firstPage);
  return targetDate ? fetchPagesOfDate(bbs, latest, targetDate, pagesPerDay) : [latest];
}

/** 来店予告を表示順に返す。同じ `article.list` を使うイベント情報は `#bbs` の外にあるため含まない。 */
const articles = ($: CheerioAPI) => $('#bbs article.list');

type Article = ReturnType<CheerioAPI>;

/** 除外する投稿者やスタッフも含め、ページ内の全投稿の番号と日付を返す。投稿のないページは掲示板の最後より後とみなす。 */
function pageInfo(html: string): PageSummary {
  const $ = loadBbsHtml(html);
  return summarizePosts(
    articles($)
      .toArray()
      .map(element => readArticleInfo($(element))),
    lastPage($),
  );
}

/** ページ送りの最大の番号を返す。ページ送りがない場合は 1 ページだけとみなす。 */
function lastPage($: CheerioAPI): number {
  const pageNos = $('#pager a')
    .toArray()
    .map(element => Number($(element).text().trim()))
    .filter(pageNo => Number.isSafeInteger(pageNo));
  return Math.max(1, ...pageNos);
}

/** 「投稿日： 2026-12-24 23:51:35 | 記事番号：63241」から、投稿Noと日本時間の投稿日時を読む。 */
function readArticleInfo(article: Article): Pick<BbsPost, 'internalNo' | 'postedAt'> {
  const text = article.find('.list_txt .days').first().text();
  const internalNo = parseInternalNo(text.match(/記事番号：\s*(\d+)\s*$/)?.[1]);
  const match = text.match(/投稿日：\s*(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})(?!\d)/);
  return { internalNo, postedAt: match && japanTime(match[1], match[2], match[3], match[4], match[5], match[6]) };
}

/**
 * ページ内の来店予告を表示順に返す。取得日付や登録済みの投稿Noを指定した場合は、その範囲の投稿だけを返す。
 * 性別が「スタッフ」の投稿と、投稿への店舗の返信は、除外投稿者名の設定にかかわらず対象外とする。
 */
export function parseMadonna(html: string, excludedAuthors: readonly string[], range: AnalysisRange = {}): BbsPost[] {
  const $ = loadBbsHtml(html);
  const posts: BbsPost[] = [];
  for (const element of articles($)) {
    const article = $(element);
    // 「名前: 投稿者 (男性)」の形式。投稿者名にも括弧が入ることがあるため、最後の括弧だけを性別とする。
    const [, name, gender] =
      article
        .find('.list_name')
        .first()
        .text()
        .trim()
        .match(/^名前:\s*(.*?)\s*\(([^()]*)\)$/s) ?? [];
    if (gender === 'スタッフ') continue;
    const authorName = eligibleAuthor(name, excludedAuthors);
    if (!authorName) continue;

    const info = readArticleInfo(article);
    if (!isInRange(info, range)) continue;

    // 投稿日と記事番号は本文と同じ要素に入っている。
    const body = article.find('.list_txt').first();
    body.children('.days').remove();
    posts.push({
      ...info,
      authorName,
      authorType: parseGender(gender),
      // 掲示板にタイトルはない。
      title: '',
      content: paragraphsText($, body),
    });
  }
  return posts;
}
