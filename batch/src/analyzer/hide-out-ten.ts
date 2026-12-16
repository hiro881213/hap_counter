import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate, dayMs } from '../shared/business-date.ts';
import { eligibleAuthor, parseInternalNo } from './post-fields.ts';

type AccessBbs = (url: string) => Promise<string>;

/**
 * 掲示板は5:00区切りの1日分を1ページとして新しい順に返す。投稿のない日はページがないため、
 * 日数の差から対象ページの範囲を絞り込む。対象日のページがない場合は undefined を返す。
 */
export async function fetchHideOutTen(url: URL, access: AccessBbs, targetDate?: string): Promise<string | undefined> {
  const fetchPage = (page: number) => access(new URL(`/bbs-api/posts?page=${page}`, url).href);
  const latest = await fetchPage(1);
  if (!targetDate) return latest;

  const { date: latestDate, totalPages } = pageInfo(latest);
  if (latestDate === targetDate) return latest;
  if (!latestDate || latestDate < targetDate) return;
  let first = 2;
  let last = Math.min(totalPages, 1 + daysBetween(targetDate, latestDate));
  let page = last;
  while (first <= last) {
    const json = await fetchPage(page);
    const { date } = pageInfo(json);
    if (date === targetDate) return json;
    if (!date) return;
    if (date < targetDate) {
      first = Math.max(first, page - daysBetween(date, targetDate));
      last = page - 1;
      page = first;
    } else {
      first = page + 1;
      last = Math.min(last, page + daysBetween(targetDate, date));
      page = last;
    }
  }
}

function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / dayMs;
}

function pageInfo(json: string): { date: string | undefined; totalPages: number } {
  const { posts, totalPages } = JSON.parse(json) ?? {};
  if (!Array.isArray(posts) || !Number.isInteger(totalPages)) throw new Error('掲示板のページ情報が不正です。');
  const dates = posts
    .map(post => new Date(post?.createdAt ?? Number.NaN))
    .filter(time => Number.isFinite(time.getTime()))
    .map(businessDate);
  return { date: dates.sort().at(-1), totalPages };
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
