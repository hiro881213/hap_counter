import { createThreadBbs } from './thread-bbs.ts';

// 1週間に1ページほど増える。見当には1以上の整数を使うため、1日1ページとして探し始める。
// 店舗の投稿者名は「BAR SPEAR」で、「SPEAR」だけの返信もある。
export const { fetch: fetchSpear, parse: parseSpear } = createThreadBbs({
  pagesPerDay: 1,
  staffNames: ['SPEAR'],
});
