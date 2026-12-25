import { createArticleBbs } from './article-bbs.ts';

// 1日に2ページほど増える。
export const { fetch: fetchGently, parse: parseGently } = createArticleBbs(2);
