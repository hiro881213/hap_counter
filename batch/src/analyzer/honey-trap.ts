import { createThreadBbs } from './thread-bbs.ts';

// 1日に1ページほど増える。店舗の投稿者名には、空白のあるものとないものが混ざっている。
export const { fetch: fetchHoneyTrap, parse: parseHoneyTrap } = createThreadBbs({
  pagesPerDay: 1,
  staffNames: ['Honey Trap', 'HoneyTrap'],
});
