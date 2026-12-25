import { setTimeout as wait } from 'node:timers/promises';
import type { CheerioAPI } from 'cheerio/slim';
import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { dayMs } from '../shared/business-date.ts';
import { childPageUrl, loadBbsHtml, paragraphsText } from './html-page.ts';
import { fetchPagesInRange, summarizePosts, type PagedBbs, type PageSummary } from './paging.ts';
import { eligibleAuthor, isInRange, isNewerNo, japanTime, parseInternalNo } from './post-fields.ts';

/**
 * 1ページは7件で、1日に6ページほど増える。ページ送りから最後のページが分からないため、
 * 探す範囲が広がらないよう、対象日より少し古いページから探し始める。
 */
const pagesPerDay = 8;
/** ページ送りには前後のページしか表示されないため、実際のページ数（2026年12月で約12,000）より大きい値にする。 */
const lastPage = 20_000;

/** 続けて取得すると掲示板のアクセス制限（HTTP 429）にかかるため、2ページ目からはこの間隔を空ける。 */
const pageIntervalMs = 1_000;

/** 店舗がお知らせと返信に使う投稿者名。 */
const staffName = '440';

/** 1 を最新とするページ番号から、そのページのURL（`link<番号>`）を返す。 */
export function bar440PageUrl(url: URL, page: number): string {
  // 最新のページは、登録された掲示板URLをそのまま取得する。
  return page === 1 ? url.href : childPageUrl(url, `link${page}`);
}

/** 解析する範囲の投稿があるページを返す。 */
export async function fetchBar440(
  url: URL,
  access: AccessBbs,
  range: AnalysisRange,
  intervalMs = pageIntervalMs,
): Promise<string[]> {
  const bbs: PagedBbs = {
    firstPage: 1,
    fetchPage: async page => {
      // 最初に取得するのは常に最新のページ。
      if (page > 1) await wait(intervalMs);
      return access(bar440PageUrl(url, page));
    },
    summarize: pageInfo,
  };
  const pages = await fetchPagesInRange(bbs, range, pagesPerDay);
  // pageInfo は翌日の返信のページも対象日に含めるため、その日の来店予告があるページだけを残す。
  return range.targetDate ? pages.filter(html => parseBar440(html, [], range).length) : pages;
}

type Element = ReturnType<CheerioAPI>;
type PostInfo = Pick<BbsPost, 'internalNo' | 'postedAt'>;

/** スレッドを表示順に返す。 */
const threads = ($: CheerioAPI) => $('article.layer_pop');

/**
 * スレッドは投稿順ではなく、最後に返信があった順に並ぶ。そのためページの番号と日付には、各スレッドの最後の投稿か返信を使う。
 * 閉店後の投稿には翌日の営業日に返信が付くため、最後の返信の前日も、そのページに投稿がある可能性のある日付に含める。
 */
function pageInfo(html: string): PageSummary {
  const $ = loadBbsHtml(html);
  const latest = threads($)
    .toArray()
    .map(element => latestInfo($, $(element)));
  const dayBefore = latest.map(({ internalNo, postedAt }) => ({
    internalNo,
    postedAt: postedAt && new Date(postedAt.getTime() - dayMs),
  }));
  return summarizePosts([...latest, ...dayBefore], lastPage);
}

/** スレッドの投稿と返信のうち、番号が最も大きいものを返す。 */
function latestInfo($: CheerioAPI, thread: Element): PostInfo {
  return thread
    .find('.res_waku .rwi')
    .toArray()
    .map(element => readInfo($(element), $(element)))
    .reduce(
      (latest, reply) => (isNewerNo(reply.internalNo, latest.internalNo) ? reply : latest),
      readThreadInfo(thread),
    );
}

const readThreadInfo = (thread: Element) => readInfo(thread.find('.threadTitle').first(), thread);

/** `no<番号>` の id から投稿No、「2026/12/25 23:38 No.177174」から日本時間の投稿日時を読む。 */
function readInfo(numbered: Element, post: Element): PostInfo {
  const internalNo = parseInternalNo(numbered.attr('id')?.match(/^no(\d+)$/)?.[1]);
  const match = post
    .find('.user-meta')
    .first()
    .text()
    .match(/^\s*(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2})(?!\d)/);
  return { internalNo, postedAt: match && japanTime(match[1], match[2], match[3], match[4], match[5]) };
}

/**
 * ページ内の来店予告を表示順に返す。取得日付や登録済みの投稿Noを指定した場合は、その範囲の投稿だけを返す。
 * 店舗のお知らせとスレッドへの返信は、除外投稿者名の設定にかかわらず対象外とする。
 */
export function parseBar440(html: string, excludedAuthors: readonly string[], range: AnalysisRange = {}): BbsPost[] {
  const $ = loadBbsHtml(html);
  // 返信にも同じクラスで投稿者名や本文が入っているため、先に取り除く。
  $('.res_waku').remove();
  const posts: BbsPost[] = [];
  for (const element of threads($)) {
    const thread = $(element);
    const authorName = eligibleAuthor(thread.find('.user-name').first().text().trim(), excludedAuthors);
    if (!authorName || authorName === staffName) continue;

    const info = readThreadInfo(thread);
    if (!isInRange(info, range)) continue;

    const body = thread.find('.mainText').first();
    if (!body.length) throw new Error('掲示板の本文が取得できません。');
    posts.push({
      ...info,
      authorName,
      authorType: parseAuthorType(authorName),
      title: thread.find('.threadTitle h2').first().text().trim(),
      content: paragraphsText($, body),
    });
  }
  return posts;
}

/** 掲示板に性別の欄はなく、アイコンも動物の絵のため、投稿者名に書かれた記号だけで判定する。 */
function parseAuthorType(authorName: string): BbsPost['authorType'] {
  const man = authorName.includes('♂');
  const woman = authorName.includes('♀');
  if (man && woman) return 'CAPPLE';
  if (man) return 'MAN';
  return woman ? 'WOMAN' : 'OTHER';
}
