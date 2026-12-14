import type { BbsPost } from '../model/bbs-post.ts';
import { eligibleAuthor, parseInternalNo } from './post-fields.ts';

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
