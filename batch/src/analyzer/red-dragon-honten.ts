import { load } from 'cheerio/slim';
import type { BbsPost } from '../model/bbs-post.ts';

export function parseRedDragonHonten(html: string, excludedAuthors: string[]): BbsPost | undefined {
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

    // NUMERIC(16, 0) は安全な整数の範囲を超えるため文字列のまま扱う。
    const numberText = info.find('span.num').first().text().trim();
    const internalNo = numberText.match(/^(?:No\.?\s*)?(\d{1,16})$/i)?.[1];
    if (!internalNo) throw new Error('掲示板内番号が不正です。');

    const title = article.children('strong').first();
    const body = article
      .children('p')
      .children('span[style]')
      .filter((_, span) => /(?:^|;)\s*color\s*:\s*[^;\s]/i.test($(span).attr('style') ?? ''))
      .first();
    if (!title.length || !body.length) throw new Error('掲示板のタイトルまたは本文が取得できません。');
    body.find('br').replaceWith('\n');
    return { internalNo, authorName, title: title.text().trim(), content: body.text().trim() };
  }
}
