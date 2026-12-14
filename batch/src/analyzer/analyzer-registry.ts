import type { BbsPost } from '../model/bbs-post.ts';
import { isHttpUrl } from '../shared/http-url.ts';
import { parseRedDragonHonten } from './red-dragon-honten.ts';

interface BbsAnalyzer {
  supports: (url: URL) => boolean;
  requestUrl?: (url: URL) => string;
  parse?: (html: string, excludedAuthors: readonly string[]) => BbsPost | undefined;
}

const analyzers = new Map<string, readonly BbsAnalyzer[]>([
  ['HIDE_OUT_TEN', [{ supports: isHttpUrl, requestUrl: url => new URL('/bbs-api/posts?page=1', url).href }]],
  ['RED_DRAGON_HONTEN', [{ supports: isHttpUrl, parse: parseRedDragonHonten }]],
]);

export function resolveAnalyzer(identifier: string, url: string) {
  const candidates = analyzers.get(identifier);
  if (!candidates) return;
  if (!url) throw new Error('店舗の掲示板URLが設定されていません。');
  const parsed = URL.parse(url);
  const analyzer = parsed && candidates.find(candidate => candidate.supports(parsed));
  if (!analyzer) throw new Error('解析に対応していない掲示板URLです。');
  return { requestUrl: analyzer.requestUrl?.(parsed) ?? url, parse: analyzer.parse };
}
