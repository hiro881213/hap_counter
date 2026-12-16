import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate, dayMs } from '../shared/business-date.ts';
import { eligibleAuthor, parseInternalNo } from './post-fields.ts';

type AccessBbs = (url: string) => Promise<string>;

/**
 * 取得日付を省略した場合は最新のページだけを返す。指定した場合は、新しい順に並ぶページから
 * その日の投稿がある最初のページを探し、その日の投稿がなくなるまで次のページを取得して返す。
 */
export async function fetchHideOutTen(url: URL, access: AccessBbs, targetDate?: string): Promise<string[]> {
  const fetchPage = (page: number) => access(new URL(`/bbs-api/posts?page=${page}`, url).href);
  const latest = await fetchPage(1);
  if (!targetDate) return [latest];

  const { dates: latestDates, totalPages } = pageInfo(latest);
  const latestDate = latestDates.at(-1);
  if (!latestDate || latestDate < targetDate) return [];

  const matched = new Map<number, string>();
  if (latestDates.includes(targetDate)) {
    matched.set(1, latest);
  } else {
    let first = 2;
    let last = totalPages;
    // 通常は1日分が1ページのため、日数の差から見当をつけて探し始める。
    let page = Math.min(last, 1 + daysBetween(targetDate, latestDate));
    while (first <= last) {
      const json = await fetchPage(page);
      const { dates } = pageInfo(json);
      const found = dates.includes(targetDate);
      if (found) matched.set(page, json);
      if (!found && (dates.at(-1) ?? '') > targetDate) first = page + 1;
      else last = page - 1;
      // 見つかった場合は、同じ日の投稿が直前のページにもないかを確認する。
      page = found ? last : Math.floor((first + last) / 2);
    }
  }
  if (!matched.size) return [];

  const pages: string[] = [];
  for (let page = Math.min(...matched.keys()); page <= totalPages; page++) {
    const json = matched.get(page) ?? (await fetchPage(page));
    if (!pageInfo(json).dates.includes(targetDate)) break;
    pages.push(json);
  }
  return pages;
}

function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / dayMs;
}

/** ページ内の投稿日付を古い順に返す。 */
function pageInfo(json: string): { dates: string[]; totalPages: number } {
  const { posts, totalPages } = JSON.parse(json) ?? {};
  if (!Array.isArray(posts) || !Number.isInteger(totalPages)) throw new Error('掲示板のページ情報が不正です。');
  const dates = posts
    .map(post => new Date(post?.createdAt ?? Number.NaN))
    .filter(time => Number.isFinite(time.getTime()))
    .map(businessDate);
  return { dates: dates.sort(), totalPages };
}

export function parseHideOutTen(json: string, excludedAuthors: readonly string[]): BbsPost[] {
  // 16桁の投稿番号は JavaScript の安全な整数範囲を超えるため原文を使う。
  const data = JSON.parse(json, (key, value, context?: { source?: string }) =>
    key === 'number' && typeof value === 'number' ? context?.source : value,
  );
  if (!Array.isArray(data?.posts)) throw new Error('掲示板の posts が不正です。');

  const posts: BbsPost[] = [];
  for (const post of data.posts) {
    const authorName = eligibleAuthor(post?.nickname, excludedAuthors);
    if (!authorName) continue;

    const { number, title, message, gender, createdAt } = post;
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
