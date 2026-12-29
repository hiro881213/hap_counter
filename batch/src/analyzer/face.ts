import { createThreadBbs } from './thread-bbs.ts';

// 3日に1ページほど増える。見当には1以上の整数を使うため、1日1ページとして探し始める。
export const { fetch: fetchFace, parse: parseFace } = createThreadBbs({
  pagesPerDay: 1,
  staffNames: ['BARフェイス'],
});
