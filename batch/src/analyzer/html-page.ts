import { load, type CheerioAPI } from 'cheerio/slim';

/** 掲示板のHTMLを読み込む。空白やコメントだけの場合は失敗とする。 */
export function loadBbsHtml(html: string): CheerioAPI {
  const $ = load(html);
  const root = $.root();
  if (!root.children().length && !root.text().trim()) {
    throw new Error('掲示板のHTMLが空です。');
  }
  return $;
}

/** 本文の br を、原文の改行と区別して残すための目印（私用領域の文字）。 */
const lineBreak = '\uE000';

/**
 * WordPress の本文の p を、p ごと・br ごとに改行してつなぐ。
 * 原文の改行は表示どおり空白として扱う（br の後の整形の改行は除く）。
 */
export function paragraphsText($: CheerioAPI, paragraphs: ReturnType<CheerioAPI>): string {
  paragraphs.find('br').replaceWith(lineBreak);
  return paragraphs
    .toArray()
    .map(p =>
      $(p)
        .text()
        .replace(/\s*\n\s*/g, ' ')
        .replace(/ ?\uE000 ?/g, '\n')
        .trim(),
    )
    .join('\n');
}
