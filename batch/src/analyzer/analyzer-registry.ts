import { isHttpUrl } from '../shared/http-url.ts';
import { parseRedDragonHonten } from './red-dragon-honten.ts';

const analyzers = [
  {
    identifier: 'RED_DRAGON_HONTEN',
    supports: (url: URL) => isHttpUrl(url),
    parse: parseRedDragonHonten,
  },
];

export function resolveAnalyzer(identifier: string, url: string) {
  const candidates = analyzers.filter(analyzer => analyzer.identifier === identifier);
  if (!candidates.length) return;
  if (!url) throw new Error('店舗の掲示板URLが設定されていません。');
  const parsed = URL.parse(url);
  const analyzer = parsed && candidates.find(candidate => candidate.supports(parsed));
  if (!analyzer) throw new Error('解析に対応していない掲示板URLです。');
  return analyzer;
}
