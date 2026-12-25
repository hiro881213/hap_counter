import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import type { Store } from '../model/store.ts';
import { isHttpUrl } from '../shared/http-url.ts';
import { fetchBar440, parseBar440 } from './bar-440.ts';
import { fetchDears, parseDears } from './dears.ts';
import { fetchEsz, parseEsz } from './esz.ts';
import { fetchEve, parseEve } from './eve.ts';
import { fetchGently, parseGently } from './gently.ts';
import { fetchHideOutTen, fetchHideOutTenUntil, parseHideOutTen } from './hide-out-ten.ts';
import { fetchKuroneko, parseKuroneko } from './kuroneko.ts';
import { fetchMadonna, parseMadonna } from './madonna.ts';
import { fetchPapillon, parsePapillon } from './papillon.ts';
import { isInRange } from './post-fields.ts';
import { fetchRedDragonHonten2, parseRedDragonHonten2 } from './red-dragon-honten-2.ts';
import { fetchRedDragonHonten, parseRedDragonHonten } from './red-dragon-honten.ts';
import { fetchRomantic, parseRomantic } from './romantic.ts';
import { fetchSecondNanba, parseSecondNanba } from './second-nanba.ts';

interface BbsAnalyzer {
  /** 解析するページを返す。対象日のページがない場合は空にする。省略時は掲示板URLをそのまま取得する。 */
  fetch?: (url: URL, access: AccessBbs, range: AnalysisRange) => Promise<string[]>;
  parse: (html: string, excludedAuthors: readonly string[], range: AnalysisRange) => BbsPost[];
  /** 複数ページの原文を1つにまとめる。省略時は JSON の配列にする。 */
  join?: (pages: string[]) => string;
}

const joinJson = (pages: string[]) => `[${pages.join(',\n')}]`;

const analyzers = new Map<string, BbsAnalyzer>([
  [
    'HIDE_OUT_TEN',
    {
      fetch: (url, access, { targetDate, latestSavedNo }) =>
        latestSavedNo ? fetchHideOutTenUntil(url, access, latestSavedNo) : fetchHideOutTen(url, access, targetDate),
      parse: (json, excludedAuthors, range) =>
        parseHideOutTen(json, excludedAuthors).filter(post => isInRange(post, range)),
    },
  ],
  [
    'RED_DRAGON_HONTEN',
    {
      fetch: fetchRedDragonHonten,
      parse: parseRedDragonHonten,
      join: pages => pages.join('\n'),
    },
  ],
  [
    'RED_DRAGON_HONTEN_2',
    {
      fetch: (_url, access, range) => fetchRedDragonHonten2(access, range),
      parse: parseRedDragonHonten2,
    },
  ],
  [
    'ESZ',
    {
      fetch: (_url, access) => fetchEsz(access),
      parse: parseEsz,
    },
  ],
  [
    'DEARS',
    {
      fetch: fetchDears,
      parse: parseDears,
      join: pages => pages.join('\n'),
    },
  ],
  [
    'KURONEKO',
    {
      fetch: (_url, access, range) => fetchKuroneko(access, range),
      parse: parseKuroneko,
    },
  ],
  [
    'EVE',
    {
      fetch: fetchEve,
      parse: parseEve,
    },
  ],
  [
    'ROMANTIC',
    {
      fetch: fetchRomantic,
      parse: parseRomantic,
      join: pages => pages.join('\n'),
    },
  ],
  [
    'PAPILLON',
    {
      fetch: fetchPapillon,
      parse: parsePapillon,
      join: pages => pages.join('\n'),
    },
  ],
  [
    'MADONNA',
    {
      fetch: fetchMadonna,
      parse: parseMadonna,
      join: pages => pages.join('\n'),
    },
  ],
  [
    'GENTLY',
    {
      fetch: fetchGently,
      parse: parseGently,
      join: pages => pages.join('\n'),
    },
  ],
  [
    'SECOND_NANBA',
    {
      fetch: fetchSecondNanba,
      parse: parseSecondNanba,
      join: pages => pages.join('\n'),
    },
  ],
  [
    '440',
    {
      fetch: fetchBar440,
      parse: parseBar440,
      join: pages => pages.join('\n'),
    },
  ],
]);

export function resolveAnalyzer(identifier: Store['identifier'], url: string) {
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
    join: (pages: string[]) => (pages.length > 1 ? (analyzer.join ?? joinJson)(pages) : (pages[0] ?? '')),
  };
}
