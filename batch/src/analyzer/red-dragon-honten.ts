import { load } from 'cheerio/slim';
import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate } from '../shared/business-date.ts';
import { eligibleAuthor, parseInternalNo } from './post-fields.ts';

/** 対象日を省略した場合は先頭の1件、指定した場合はその日の全件を返す。 */
export function parseRedDragonHonten(html: string, excludedAuthors: readonly string[], targetDate?: string): BbsPost[] {
  const $ = load(html);
  const root = $.root();
  if (!root.children().length && !root.text().trim()) {
    throw new Error('掲示板のHTMLが空です。');
  }

  const posts: BbsPost[] = [];
  for (const element of $('div.art')) {
    const article = $(element);
    const info = article.find('div.art-info').first();
    const authorName = eligibleAuthor(info.find('b').first().text().trim(), excludedAuthors);
    if (!authorName) continue;
    const timeNode = article.find('img[src="./cmn/time.png"]').first().get(0)?.nextSibling;
    const postedAt = parsePostedAt(timeNode ? $(timeNode).text() : '');
    if (targetDate && (!postedAt || businessDate(postedAt) !== targetDate)) continue;

    const internalNo = parseInternalNo(
      info
        .find('span.num')
        .first()
        .text()
        .trim()
        .replace(/^No\.?\s*/i, ''),
    );
    const title = article.children('strong').first();
    const body = article
      .find('> p > span[style]')
      .filter((_, span) => /(?:^|;)\s*color\s*:\s*[^;\s]/i.test($(span).attr('style') ?? ''))
      .first();
    if (!title.length || !body.length) throw new Error('掲示板のタイトルまたは本文が取得できません。');
    body.find('br').replaceWith('\n');
    const face = article.find('p img[src^="./cmn/face/"]').first();
    posts.push({
      internalNo,
      authorName,
      authorType: parseAuthorType(face.attr('src')),
      postedAt,
      title: title.text().trim(),
      content: body.text().trim(),
    });
    if (!targetDate) break;
  }
  return posts;
}

function parseAuthorType(src: string | undefined): BbsPost['authorType'] {
  switch (src) {
    case './cmn/face/capple.gif':
      return 'CAPPLE';
    case './cmn/face/otoko.gif':
      return 'MAN';
    case './cmn/face/onana.gif':
      return 'WOMAN';
    default:
      return 'OTHER';
  }
}

const japanOffsetMs = 9 * 60 * 60 * 1000;

function parsePostedAt(text: string): Date | null {
  const match = text.match(
    /^\s*(\d{4})\/(\d{1,2})\/(\d{1,2})(?:\([a-z]{3}\))?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?![\d:])/i,
  );
  if (!match) return null;
  const [, year, month, day, hour, minute, second = '00'] = match;
  const local = new Date(Date.UTC(+year, +month - 1, +day, +hour, +minute, +second));
  // Date.UTC が補正した存在しない日付は採用しない。
  if (local.getUTCMonth() !== +month - 1 || local.getUTCDate() !== +day || +hour > 23 || +minute > 59 || +second > 59) {
    return null;
  }
  return new Date(local.getTime() - japanOffsetMs);
}
