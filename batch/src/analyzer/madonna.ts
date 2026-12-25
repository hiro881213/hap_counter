import { createArticleBbs } from './article-bbs.ts';

// 1日に6ページほど増える。
export const { fetch: fetchMadonna, parse: parseMadonna } = createArticleBbs(6);
