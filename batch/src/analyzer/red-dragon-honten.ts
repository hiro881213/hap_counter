import { load } from 'cheerio/slim';

export function parseRedDragonHonten(html: string): string {
  // 管理画面には再シリアライズせず取得した HTML をそのまま返す。
  const root = load(html).root();
  if (!root.children().length && !root.text().trim()) {
    throw new Error('掲示板のHTMLが空です。');
  }
  return html;
}
