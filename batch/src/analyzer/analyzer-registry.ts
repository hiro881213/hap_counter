import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate } from '../shared/business-date.ts';
import { isHttpUrl } from '../shared/http-url.ts';
import { fetchHideOutTen, parseHideOutTen } from './hide-out-ten.ts';
import { parseRedDragonHonten } from './red-dragon-honten.ts';

interface BbsAnalyzer {
  /** 対象日のページがない場合は undefined を返す。省略時は掲示板URLをそのまま取得する。 */
  fetch?: (url: URL, access: (url: string) => Promise<string>, targetDate?: string) => Promise<string | undefined>;
  parse: (html: string, excludedAuthors: readonly string[], targetDate?: string) => BbsPost[];
}

const analyzers = new Map<string, BbsAnalyzer>([
  [
    'HIDE_OUT_TEN',
    {
      fetch: fetchHideOutTen,
      parse: (json, excludedAuthors, targetDate) =>
        parseHideOutTen(json, excludedAuthors).filter(
          ({ postedAt }) => !targetDate || (postedAt && businessDate(postedAt) === targetDate),
        ),
    },
  ],
  ['RED_DRAGON_HONTEN', { parse: parseRedDragonHonten }],
]);

export function resolveAnalyzer(identifier: string, url: string) {
  const analyzer = analyzers.get(identifier);
  if (!analyzer) return;
  if (!url) throw new Error('店舗の掲示板URLが設定されていません。');
  const parsed = URL.parse(url);
  if (!isHttpUrl(parsed)) throw new Error('解析に対応していない掲示板URLです。');
  return {
    fetch: (access: (url: string) => Promise<string>, targetDate?: string) =>
      analyzer.fetch ? analyzer.fetch(parsed, access, targetDate) : access(url),
    parse: analyzer.parse,
  };
}
