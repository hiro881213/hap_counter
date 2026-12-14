import type { BbsPost } from '../model/bbs-post.ts';
import { isHttpUrl } from '../shared/http-url.ts';
import { parseHideOutTen } from './hide-out-ten.ts';
import { parseRedDragonHonten } from './red-dragon-honten.ts';

interface BbsAnalyzer {
  requestUrl?: (url: URL) => string;
  parse: (html: string, excludedAuthors: readonly string[]) => BbsPost[];
}

const analyzers = new Map<string, BbsAnalyzer>([
  ['HIDE_OUT_TEN', { parse: parseHideOutTen, requestUrl: url => new URL('/bbs-api/posts?page=1', url).href }],
  [
    'RED_DRAGON_HONTEN',
    {
      parse(html, excludedAuthors) {
        const post = parseRedDragonHonten(html, excludedAuthors);
        return post ? [post] : [];
      },
    },
  ],
]);

export function resolveAnalyzer(identifier: string, url: string) {
  const analyzer = analyzers.get(identifier);
  if (!analyzer) return;
  if (!url) throw new Error('店舗の掲示板URLが設定されていません。');
  const parsed = URL.parse(url);
  if (!isHttpUrl(parsed)) throw new Error('解析に対応していない掲示板URLです。');
  return { requestUrl: analyzer.requestUrl?.(parsed) ?? url, parse: analyzer.parse };
}
