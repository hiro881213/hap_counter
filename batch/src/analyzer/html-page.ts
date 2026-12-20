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
