import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost, ReplyBbs } from '../model/bbs-post.ts';
import type { Store } from '../model/store.ts';
import { isHttpUrl } from '../shared/http-url.ts';
import { fetchAgreeable, parseAgreeable } from './agreeable.ts';
import { fetchArabesque, parseArabesque } from './arabesque.ts';
import { fetchBDash, parseBDash } from './b-dash.ts';
import { fetchBar440, parseBar440 } from './bar-440.ts';
import { fetchDears, parseDears } from './dears.ts';
import { fetchEsz, parseEsz } from './esz.ts';
import { fetchEve, parseEve } from './eve.ts';
import { fetchFace, parseFace } from './face.ts';
import { fetchFilt, parseFilt } from './filt.ts';
import { fetchGently, parseGently } from './gently.ts';
import { fetchHarnesTokyo, parseHarnesTokyo } from './harnes-tokyo.ts';
import { fetchHideOutTen, fetchHideOutTenUntil, parseHideOutTen } from './hide-out-ten.ts';
import { fetchHoneyTrap, parseHoneyTrap } from './honey-trap.ts';
import { fetchKuroneko, parseKuroneko } from './kuroneko.ts';
import { fetchMadonna, parseMadonna } from './madonna.ts';
import { fetchMiyako, parseMiyako } from './miyako.ts';
import { fetchPapillon, parsePapillon } from './papillon.ts';
import { isInRange } from './post-fields.ts';
import { fetchRedDragonHonten2, parseRedDragonHonten2 } from './red-dragon-honten-2.ts';
import { fetchRedDragonHonten, parseRedDragonHonten } from './red-dragon-honten.ts';
import { fetchRomantic, parseRomantic } from './romantic.ts';
import { fetchRusk, parseRusk } from './rusk.ts';
import { fetchScarletTokyo, parseScarletTokyo } from './scarlet-tokyo.ts';
import { fetchSecondNanba, parseSecondNanba } from './second-nanba.ts';
import { fetchSpear, parseSpear } from './spear.ts';

interface BaseAnalyzer {
  /** 解析するページを返す。対象日のページがない場合は空にする。省略時は掲示板URLをそのまま取得する。 */
  fetch?: (url: URL, access: AccessBbs, range: AnalysisRange, excludedAuthors: readonly string[]) => Promise<string[]>;
  /** 複数ページの原文を1つにまとめる。省略時は JSON の配列にする。 */
  join?: (pages: string[]) => string;
}

type Parse<Result> = (html: string, excludedAuthors: readonly string[], range: AnalysisRange) => Result;

/** 個別投稿型の掲示板は parse、返信投稿型の掲示板は parseReplyBbs で解析する。 */
type BbsAnalyzer = BaseAnalyzer &
  ({ parse: Parse<BbsPost[]>; parseReplyBbs?: never } | { parse?: never; parseReplyBbs: Parse<ReplyBbs> });

const joinJson = (pages: string[]) => `[${pages.join(',\n')}]`;
const joinHtml = (pages: string[]) => pages.join('\n');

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
      join: joinHtml,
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
      join: joinHtml,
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
      join: joinHtml,
    },
  ],
  [
    'PAPILLON',
    {
      fetch: fetchPapillon,
      parse: parsePapillon,
      join: joinHtml,
    },
  ],
  [
    'MADONNA',
    {
      fetch: fetchMadonna,
      parse: parseMadonna,
      join: joinHtml,
    },
  ],
  [
    'GENTLY',
    {
      fetch: fetchGently,
      parse: parseGently,
      join: joinHtml,
    },
  ],
  [
    'SECOND_NANBA',
    {
      fetch: fetchSecondNanba,
      parse: parseSecondNanba,
      join: joinHtml,
    },
  ],
  [
    '440',
    {
      fetch: (url, access, range) => fetchBar440(url, access, range),
      parse: parseBar440,
      join: joinHtml,
    },
  ],
  [
    'RUSK',
    {
      fetch: fetchRusk,
      parseReplyBbs: parseRusk,
      join: joinHtml,
    },
  ],
  [
    'HONEY_TRAP',
    {
      fetch: fetchHoneyTrap,
      parseReplyBbs: parseHoneyTrap,
      join: joinHtml,
    },
  ],
  [
    'FACE',
    {
      fetch: fetchFace,
      parseReplyBbs: parseFace,
      join: joinHtml,
    },
  ],
  [
    'MIYAKO',
    {
      fetch: (url, access, range) => fetchMiyako(url, access, range),
      parse: parseMiyako,
      join: joinHtml,
    },
  ],
  [
    'AGREEABLE',
    {
      fetch: (url, access, range) => fetchAgreeable(url, access, range),
      parseReplyBbs: parseAgreeable,
      join: joinHtml,
    },
  ],
  [
    'FILT',
    {
      fetch: fetchFilt,
      parseReplyBbs: parseFilt,
      join: joinHtml,
    },
  ],
  [
    'SPEAR',
    {
      fetch: fetchSpear,
      parseReplyBbs: parseSpear,
      join: joinHtml,
    },
  ],
  [
    'B_DASH',
    {
      fetch: (url, access, range) => fetchBDash(url, access, range),
      parseReplyBbs: parseBDash,
      join: joinHtml,
    },
  ],
  [
    'ARABESQUE',
    {
      fetch: (url, access, range) => fetchArabesque(url, access, range),
      parseReplyBbs: parseArabesque,
      join: joinHtml,
    },
  ],
  [
    'HARNES_TOKYO',
    {
      fetch: (url, access, range) => fetchHarnesTokyo(url, access, range),
      parseReplyBbs: parseHarnesTokyo,
      join: joinHtml,
    },
  ],
  [
    'SCARLET_TOKYO',
    {
      fetch: (url, access, range) => fetchScarletTokyo(url, access, range),
      parseReplyBbs: parseScarletTokyo,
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
    ...analyzer,
    fetch: async (access: AccessBbs, range: AnalysisRange, excludedAuthors: readonly string[]) =>
      analyzer.fetch ? analyzer.fetch(parsed, access, range, excludedAuthors) : [await access(url)],
    join: (pages: string[]) => (pages.length > 1 ? (analyzer.join ?? joinJson)(pages) : (pages[0] ?? '')),
  };
}
