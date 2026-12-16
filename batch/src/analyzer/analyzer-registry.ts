import type { AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate } from '../shared/business-date.ts';
import { isHttpUrl } from '../shared/http-url.ts';
import { fetchHideOutTen, fetchHideOutTenUntil, isNewerNo, parseHideOutTen } from './hide-out-ten.ts';
import { parseRedDragonHonten } from './red-dragon-honten.ts';

interface BbsAnalyzer {
  /** 解析するページを返す。対象日のページがない場合は空にする。省略時は掲示板URLをそのまま取得する。 */
  fetch?: (url: URL, access: (url: string) => Promise<string>, range: AnalysisRange) => Promise<string[]>;
  parse: (html: string, excludedAuthors: readonly string[], range: AnalysisRange) => BbsPost[];
}

const analyzers = new Map<string, BbsAnalyzer>([
  [
    'HIDE_OUT_TEN',
    {
      fetch: (url, access, { targetDate, latestSavedNo }) =>
        latestSavedNo ? fetchHideOutTenUntil(url, access, latestSavedNo) : fetchHideOutTen(url, access, targetDate),
      parse: (json, excludedAuthors, { targetDate, latestSavedNo }) =>
        parseHideOutTen(json, excludedAuthors).filter(
          ({ internalNo, postedAt }) =>
            (!latestSavedNo || isNewerNo(internalNo, latestSavedNo)) &&
            (!targetDate || (postedAt && businessDate(postedAt) === targetDate)),
        ),
    },
  ],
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
  return {
    fetch: async (access: (url: string) => Promise<string>, range: AnalysisRange) =>
      analyzer.fetch ? analyzer.fetch(parsed, access, range) : [await access(url)],
    parse: analyzer.parse,
  };
}
