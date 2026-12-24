import type { AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate, dayMs } from '../shared/business-date.ts';
import { isNewerNo } from './post-fields.ts';

/** 新しい順に並ぶ掲示板の1ページ分の情報。除外する投稿者の投稿も含める。 */
export interface PageSummary {
  internalNos: string[];
  /** ページ内の投稿日付（YYYY-MM-DD、5:00区切り）。古い順に並べる。 */
  dates: string[];
  /** 取得できる最後のページ番号。 */
  lastPage: number;
}

/**
 * 除外する投稿者も含めたページ内の全投稿から、ページの情報を返す。
 * 投稿のないページは掲示板の最後より後とみなす。日時のない投稿は日付に含めない。
 */
export function summarizePosts(
  posts: readonly Pick<BbsPost, 'internalNo' | 'postedAt'>[],
  lastPage: number,
): PageSummary {
  return {
    internalNos: posts.map(({ internalNo }) => internalNo),
    dates: posts.flatMap(({ postedAt }) => (postedAt ? [businessDate(postedAt)] : [])).sort(),
    lastPage: posts.length ? lastPage : -1,
  };
}

export interface PagedBbs {
  /** 最新のページの番号。 */
  firstPage: number;
  fetchPage: (page: number) => Promise<string>;
  summarize: (page: string) => PageSummary;
}

/**
 * 取得日付を指定した場合はその日の投稿があるページ、登録済みの最大の投稿Noを指定した場合はそれに届くまでのページ、
 * どちらもない場合は最新のページを返す。取得中に新しい投稿が増えるとページがずれるため、同じ投稿が重複することがある。
 * pagesPerDay は1日に増えるおおよそのページ数で、取得日付のページを探し始める位置の見当に使う。
 */
export async function fetchPagesInRange(
  bbs: PagedBbs,
  { targetDate, latestSavedNo }: AnalysisRange,
  pagesPerDay: number,
): Promise<string[]> {
  if (latestSavedNo) return fetchPagesUntil(bbs, latestSavedNo);
  const latest = await bbs.fetchPage(bbs.firstPage);
  return targetDate ? fetchPagesOfDate(bbs, latest, targetDate, pagesPerDay) : [latest];
}

/**
 * 最新のページから、登録済みの投稿Noに届くまで次のページを取得して返す。
 * 登録済みの投稿が掲示板から削除されていても、それより古い番号が現れたページで止まる。
 * 各ページの並び順には頼らず、ページ内の番号で判定する。
 */
export async function fetchPagesUntil(
  { firstPage, fetchPage, summarize }: PagedBbs,
  latestSavedNo: string,
): Promise<string[]> {
  const pages: string[] = [];
  for (let page = firstPage, lastPage = firstPage; page <= lastPage; page++) {
    const html = await fetchPage(page);
    pages.push(html);
    const summary = summarize(html);
    if (summary.internalNos.some(no => !isNewerNo(no, latestSavedNo))) break;
    lastPage = summary.lastPage;
  }
  return pages;
}

/**
 * 最新のページと、その日の投稿がある最初のページを探し、その日の投稿がなくなるまで次のページを取得して返す。
 * 対象日の投稿がない場合は空にする。探し始めるページは、1日あたりのページ数と日数の差から見当をつける。
 */
export async function fetchPagesOfDate(
  { firstPage, fetchPage, summarize }: PagedBbs,
  latest: string,
  targetDate: string,
  pagesPerDay: number,
): Promise<string[]> {
  const { dates: latestDates, lastPage } = summarize(latest);
  const latestDate = latestDates.at(-1);
  if (!latestDate || latestDate < targetDate) return [];

  const pages: string[] = [];
  let nextPage = firstPage + 1;
  if (latestDates.includes(targetDate)) {
    pages.push(latest);
  } else {
    let first = firstPage + 1;
    let last = lastPage;
    let page = Math.min(last, Math.max(first, firstPage + pagesPerDay * daysBetween(targetDate, latestDate)));
    while (first <= last) {
      const html = await fetchPage(page);
      const { dates } = summarize(html);
      if (dates.includes(targetDate)) {
        if (!pages.length) nextPage = page + 1;
        pages.unshift(html);
        // 同じ日の投稿が直前のページにもないかを確認する。
        last = --page;
        continue;
      }
      // 投稿のないページは、対象日より古いページと同じく手前を探す。
      if ((dates.at(-1) ?? '') > targetDate) first = page + 1;
      else last = page - 1;
      page = Math.floor((first + last) / 2);
    }
  }

  for (; pages.length && nextPage <= lastPage; nextPage++) {
    const html = await fetchPage(nextPage);
    if (!summarize(html).dates.includes(targetDate)) break;
    pages.push(html);
  }
  return pages;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / dayMs);
}
