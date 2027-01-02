import { createDailyThreadBbs, titledThreads } from './daily-thread-bbs.ts';

export const { fetch: fetchBDash, parse: parseBDash } = createDailyThreadBbs({
  ...titledThreads('.single-topics-head h1'),
  pageLinks: '.page-numbers',
  commentList: '.list-comment',
  staffName: 'B-DASH',
  laterVisit: 'detach',
  // 開催日の前から書き込まれたコメントや、後から承認されたコメントは、登録済みの投稿より番号が古いことがある。
  skipsSavedNos: false,
});
