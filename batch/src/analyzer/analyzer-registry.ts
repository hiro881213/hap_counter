import type { AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate } from '../shared/business-date.ts';
import { isHttpUrl } from '../shared/http-url.ts';
import { fetchHideOutTen, fetchHideOutTenUntil, isNewerNo, parseHideOutTen } from './hide-out-ten.ts';
import { assertRedDragonHonten2, fetchRedDragonHonten2 } from './red-dragon-honten-2.ts';
import { parseRedDragonHonten } from './red-dragon-honten.ts';

type AccessBbs = (url: string, json?: string) => Promise<string>;

interface BbsAnalyzer {
  /** 解析するページを返す。対象日のページがない場合は空にする。省略時は掲示板URLをそのまま取得する。 */
  fetch?: (url: URL, access: AccessBbs, range: AnalysisRange) => Promise<string[]>;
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
  [
    'RED_DRAGON_HONTEN_2',
    {
      fetch: (_url, access, { targetDate }) => fetchRedDragonHonten2(access, targetDate),
      // 今は投稿データの取得だけを行い、投稿の解析と保存はまだ行わない。
      parse(json) {
        assertRedDragonHonten2(json);
        return [];
      },
    },
  ],
]);

export function resolveAnalyzer(identifier: string | null | undefined, url: string) {
  if (!identifier) throw new Error('店舗の識別子が設定されていません。');
  const analyzer = analyzers.get(identifier);
  if (!analyzer) throw new Error(`解析に対応していない識別子です: ${identifier}`);
  if (!url) throw new Error('店舗の掲示板URLが設定されていません。');
  const parsed = URL.parse(url);
  if (!isHttpUrl(parsed)) throw new Error('解析に対応していない掲示板URLです。');
  return {
    fetch: async (access: AccessBbs, range: AnalysisRange) =>
      analyzer.fetch ? analyzer.fetch(parsed, access, range) : [await access(url)],
    parse: analyzer.parse,
  };
}
