import { load } from 'cheerio/slim';
import type { BbsPost } from '../model/bbs-post.ts';

export function parseRedDragonHonten(html: string, excludedAuthors: readonly string[]): BbsPost | undefined {
  const $ = load(html);
  const root = $.root();
  if (!root.children().length && !root.text().trim()) {
    throw new Error('掲示板のHTMLが空です。');
  }

  for (const element of $('div.art')) {
    const article = $(element);
    const info = article.find('div.art-info').first();
    const authorName = info.find('b').first().text().trim();
    if (!authorName) throw new Error('掲示板の投稿者名が取得できません。');
    if (excludedAuthors.some(name => authorName.includes(name))) continue;

    const internalNo = parseInternalNo(info.find('span.num').first().text());
    const title = article.children('strong').first();
    const body = article
      .find('> p > span[style]')
      .filter((_, span) => /(?:^|;)\s*color\s*:\s*[^;\s]/i.test($(span).attr('style') ?? ''))
      .first();
    if (!title.length || !body.length) throw new Error('掲示板のタイトルまたは本文が取得できません。');
    body.find('br').replaceWith('\n');
    const metadata = info.clone();
    metadata.find('b, .num').remove();
    const text = metadata.text();
    return {
      internalNo,
      authorName,
      authorType: parseAuthorType(text),
      postedAt: parsePostedAt(info.find('time').attr('datetime') ?? text),
      title: title.text().trim(),
      content: body.text().trim(),
    };
  }
}

function parseInternalNo(text: string): string {
  // NUMERIC(16, 0) は安全な整数の範囲を超えるため文字列のまま扱う。
  const number = text.trim().match(/^(?:No\.?\s*)?(\d{1,16})$/i)?.[1];
  if (!number) throw new Error('掲示板内番号が不正です。');
  return number;
}

function parseAuthorType(text: string): BbsPost['authorType'] {
  const label = text.match(/(?:^|[\s\[【(（])(男性|女性|カップル|MAN|WOMEN|CAPPLE)(?=$|[\s\]】)）])/i)?.[1].toUpperCase();
  switch (label) {
    case '男性':
    case 'MAN':
      return 'MAN';
    case '女性':
    case 'WOMEN':
      return 'WOMEN';
    case 'カップル':
    case 'CAPPLE':
      return 'CAPPLE';
    default:
      return 'OTHER';
  }
}

function parsePostedAt(text: string): Date | null {
  const match = text.match(
    /\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\s*(?:[(（][日月火水木金土][)）])?[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:\d{2})?/,
  );
  if (!match) return null;
  const [, year, month, day, hour, minute, second = '00', zone = '+09:00'] = match;
  const date = new Date(Date.UTC(+year, +month - 1, +day));
  if (date.getUTCMonth() !== +month - 1 || date.getUTCDate() !== +day || +hour > 23) return null;
  const postedAt = new Date(date.toISOString().slice(0, 10) + 'T' + hour.padStart(2, '0') + ':' + minute + ':' + second + zone);
  return Number.isNaN(postedAt.getTime()) ? null : postedAt;
}
