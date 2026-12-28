import { createThreadBbs } from './thread-bbs.ts';

// 1日に2ページほど増える。店舗の投稿は、除外投稿者名の設定（BAR RUSK）で見分ける。
export const { fetch: fetchRusk, parse: parseRusk } = createThreadBbs({ pagesPerDay: 2 });
