import * as v from 'valibot';
import type { AccessBbs } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate } from '../shared/business-date.ts';
import { parseShape } from '../shared/parse-shape.ts';
import { fetchPagesOfDate, fetchPagesUntil, type PagedBbs, type PageSummary } from './paging.ts';
import { eligibleAuthor, parseGender, parseInternalNo } from './post-fields.ts';

// 除外する投稿者の投稿は形が違っても失敗にしないよう、投稿日時以外の項目は対象の投稿だけ検証する。
const postsSchema = v.object({
  posts: v.array(
    v.looseObject({
      // 欠落や不明な日時は null にする。
      createdAt: v.fallback(v.nullable(v.pipe(v.string(), v.toDate())), null),
    }),
  ),
});
const pageSchema = v.object({ ...postsSchema.entries, totalPages: v.pipe(v.number(), v.integer()) });
const textSchema = v.object({ title: v.string(), message: v.string() });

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
  const { posts, totalPages } = parseShape(pageSchema, parseJson(json), '掲示板のページ情報が不正です。');
  return {
    // 番号は投稿Noまでの取得でだけ使うため、必要になったときに検証する。
    get internalNos() {
      return posts.map(post => parseInternalNo(post.number));
    },
    dates: posts.flatMap(({ createdAt }) => (createdAt ? [businessDate(createdAt)] : [])).sort(),
    lastPage: totalPages,
  };
}

/** 16桁の投稿番号は JavaScript の安全な整数範囲を超えるため、数値に変換せず原文のまま返す。 */
function parseJson(json: string): unknown {
  return JSON.parse(json, (key, value, context?: { source?: string }) =>
    key === 'number' && typeof value === 'number' ? context?.source : value,
  );
}

export function parseHideOutTen(json: string, excludedAuthors: readonly string[]): BbsPost[] {
  const { posts } = parseShape(postsSchema, parseJson(json), '掲示板の posts が不正です。');
  return posts.flatMap(post => {
    const authorName = eligibleAuthor(post.nickname, excludedAuthors);
    if (!authorName) return [];

    const internalNo = parseInternalNo(post.number);
    const { title, message } = parseShape(textSchema, post, '掲示板のタイトルまたは本文が取得できません。');
    return [
      {
        internalNo,
        authorName,
        authorType: parseGender(post.gender),
        title,
        content: message,
        postedAt: post.createdAt,
      },
    ];
  });
}
