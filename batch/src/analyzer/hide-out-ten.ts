import type { AccessBbs } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate } from '../shared/business-date.ts';
import { fetchPagesOfDate, fetchPagesUntil, type PagedBbs, type PageSummary } from './paging.ts';
import { eligibleAuthor, parseGender, parseInternalNo } from './post-fields.ts';

type RawPost = Record<string, unknown> | null;

function pagedBbs(url: URL, access: AccessBbs): PagedBbs {
  return {
    firstPage: 1,
    fetchPage: page => access(new URL(`/bbs-api/posts?page=${page}`, url).href),
    summarize: pageInfo,
  };
}

/**
 * 取得日付を省略した場合は最新のページだけを返す。指定した場合は、その日の投稿があるページを返す。
 * 通常は1日分が1ページのため、日数の差から見当をつけて探し始める。
 */
export async function fetchHideOutTen(url: URL, access: AccessBbs, targetDate?: string): Promise<string[]> {
  const bbs = pagedBbs(url, access);
  const latest = await bbs.fetchPage(bbs.firstPage);
  return targetDate ? fetchPagesOfDate(bbs, latest, targetDate, 1) : [latest];
}

/** 最新のページから、登録済みの投稿Noに届くまで次のページを取得して返す。各ページの先頭にはその日で最も古い固定投稿が入る。 */
export async function fetchHideOutTenUntil(url: URL, access: AccessBbs, latestSavedNo: string): Promise<string[]> {
  return fetchPagesUntil(pagedBbs(url, access), latestSavedNo);
}

function pageInfo(json: string): PageSummary {
  const { posts, totalPages } = parseJson(json) ?? {};
  if (!Array.isArray(posts) || !Number.isInteger(totalPages)) throw new Error('掲示板のページ情報が不正です。');
  const dates = posts
    .map(post => new Date(post?.createdAt ?? Number.NaN))
    .filter(time => Number.isFinite(time.getTime()))
    .map(businessDate);
  return {
    // 番号は投稿Noまでの取得でだけ使うため、必要になったときに検証する。
    get internalNos() {
      return posts.map((post: RawPost) => parseInternalNo(post?.number));
    },
    dates: dates.sort(),
    lastPage: totalPages,
  };
}

/** 16桁の投稿番号は JavaScript の安全な整数範囲を超えるため、数値に変換せず原文のまま返す。 */
function parseJson(json: string) {
  return JSON.parse(json, (key, value, context?: { source?: string }) =>
    key === 'number' && typeof value === 'number' ? context?.source : value,
  );
}

export function parseHideOutTen(json: string, excludedAuthors: readonly string[]): BbsPost[] {
  const rawPosts: RawPost[] | undefined = parseJson(json)?.posts;
  if (!Array.isArray(rawPosts)) throw new Error('掲示板の posts が不正です。');

  const posts: BbsPost[] = [];
  for (const post of rawPosts) {
    const authorName = eligibleAuthor(post?.nickname, excludedAuthors);
    if (!authorName) continue;

    const { number, title, message, gender, createdAt } = post ?? {};
    const internalNo = parseInternalNo(number);
    if (typeof title !== 'string' || typeof message !== 'string') {
      throw new Error('掲示板のタイトルまたは本文が取得できません。');
    }
    const postedAt = typeof createdAt === 'string' ? new Date(createdAt) : null;
    posts.push({
      internalNo,
      authorName,
      authorType: parseGender(gender),
      title,
      content: message,
      postedAt: postedAt && Number.isFinite(postedAt.getTime()) ? postedAt : null,
    });
  }
  return posts;
}
