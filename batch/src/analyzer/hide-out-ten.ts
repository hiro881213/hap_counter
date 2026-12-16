import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate, dayMs } from '../shared/business-date.ts';
import { eligibleAuthor, parseInternalNo } from './post-fields.ts';

type AccessBbs = (url: string) => Promise<string>;
type RawPost = Record<string, unknown> | null;

const pageFetcher = (url: URL, access: AccessBbs) => (page: number) =>
  access(new URL(`/bbs-api/posts?page=${page}`, url).href);

/**
 * 取得日付を省略した場合は最新のページだけを返す。指定した場合は、新しい順に並ぶページから
 * その日の投稿がある最初のページを探し、その日の投稿がなくなるまで次のページを取得して返す。
 */
export async function fetchHideOutTen(url: URL, access: AccessBbs, targetDate?: string): Promise<string[]> {
  const fetchPage = pageFetcher(url, access);
  const latest = await fetchPage(1);
  if (!targetDate) return [latest];

  const { dates: latestDates, totalPages } = pageInfo(latest);
  const latestDate = latestDates.at(-1);
  if (!latestDate || latestDate < targetDate) return [];

  const pages: string[] = [];
  let nextPage = 2;
  if (latestDates.includes(targetDate)) {
    pages.push(latest);
  } else {
    let first = 2;
    let last = totalPages;
    // 通常は1日分が1ページのため、日数の差から見当をつけて探し始める。
    let page = Math.min(last, 1 + daysBetween(targetDate, latestDate));
    while (first <= last) {
      const json = await fetchPage(page);
      const { dates } = pageInfo(json);
      if (dates.includes(targetDate)) {
        if (!pages.length) nextPage = page + 1;
        pages.unshift(json);
        // 同じ日の投稿が直前のページにもないかを確認する。
        last = --page;
        continue;
      }
      if ((dates.at(-1) ?? '') > targetDate) first = page + 1;
      else last = page - 1;
      page = Math.floor((first + last) / 2);
    }
  }

  for (; pages.length && nextPage <= totalPages; nextPage++) {
    const json = await fetchPage(nextPage);
    if (!pageInfo(json).dates.includes(targetDate)) break;
    pages.push(json);
  }
  return pages;
}

/**
 * 最新のページから、登録済みの投稿Noに届くまで次のページを取得して返す。
 * 各ページの先頭にはその日で最も古い固定投稿が入るため、並び順ではなくページ内の番号で判定する。
 * 登録済みの投稿が掲示板から削除されていても、それより古い番号が現れたページで止まる。
 */
export async function fetchHideOutTenUntil(url: URL, access: AccessBbs, latestSavedNo: string): Promise<string[]> {
  const fetchPage = pageFetcher(url, access);
  const pages: string[] = [];
  for (let page = 1, totalPages = 1; page <= totalPages; page++) {
    const json = await fetchPage(page);
    pages.push(json);
    const info = pageInfo(json);
    if (info.posts.some(post => !isNewerNo(parseInternalNo(post?.number), latestSavedNo))) break;
    totalPages = info.totalPages;
  }
  return pages;
}

export function isNewerNo(internalNo: string, latestSavedNo: string): boolean {
  return BigInt(internalNo) > BigInt(latestSavedNo);
}

function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / dayMs;
}

interface PageInfo {
  posts: RawPost[];
  /** ページ内の投稿日付。古い順に並べる。 */
  dates: string[];
  totalPages: number;
}

function pageInfo(json: string): PageInfo {
  const { posts, totalPages } = parseJson(json) ?? {};
  if (!Array.isArray(posts) || !Number.isInteger(totalPages)) throw new Error('掲示板のページ情報が不正です。');
  const dates = posts
    .map(post => new Date(post?.createdAt ?? Number.NaN))
    .filter(time => Number.isFinite(time.getTime()))
    .map(businessDate);
  return { posts, dates: dates.sort(), totalPages };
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

function parseGender(gender: unknown): BbsPost['authorType'] {
  switch (gender) {
    case '男性':
      return 'MAN';
    case '女性':
      return 'WOMAN';
    case 'カップル':
      return 'CAPPLE';
    default:
      return 'OTHER';
  }
}
