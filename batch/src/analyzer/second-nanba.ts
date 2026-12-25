import { createArticleBbs } from './article-bbs.ts';

// 1日に1ページほど増える。
export const { fetch: fetchSecondNanba, parse: parseSecondNanba } = createArticleBbs(1);
