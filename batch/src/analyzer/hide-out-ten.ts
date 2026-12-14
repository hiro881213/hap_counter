import type { BbsPost } from '../model/bbs-post.ts';

export function parseHideOutTen(json: string, excludedAuthors: readonly string[]): BbsPost | undefined {
  // 16桁の投稿番号は JavaScript の安全な整数範囲を超えるため原文を使う。
  const data = JSON.parse(json, (key, value, context?: { source?: string }) =>
    key === 'number' && typeof value === 'number' ? context?.source : value,
  );
  if (!Array.isArray(data?.posts)) throw new Error('掲示板の posts が不正です。');

  for (const post of data.posts) {
    const authorName = post?.nickname;
    if (typeof authorName !== 'string' || !authorName.trim()) throw new Error('掲示板の投稿者名が取得できません。');
    if (excludedAuthors.some(name => authorName.includes(name))) continue;

    const { number, title, message, gender, createdAt } = post;
    if (typeof number !== 'string' || !/^\d{1,16}$/.test(number)) throw new Error('掲示板内番号が不正です。');
    if (typeof title !== 'string' || typeof message !== 'string') {
      throw new Error('掲示板のタイトルまたは本文が取得できません。');
    }
    const postedAt = typeof createdAt === 'string' ? new Date(createdAt) : null;
    return {
      internalNo: number,
      authorName,
      authorType: parseGender(gender),
      title,
      content: message,
      postedAt: postedAt && Number.isFinite(postedAt.getTime()) ? postedAt : null,
    };
  }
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
