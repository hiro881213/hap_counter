import { createVisitFirestore, fieldFilter } from './visit-firestore.ts';

// 同じコレクションに他店の投稿も入っているため、店舗で絞り込む。
export const { fetch: fetchRedDragonHonten2, parse: parseRedDragonHonten2 } = createVisitFirestore(
  'visit-announcement',
  [fieldFilter('store', 'EQUAL', { stringValue: 'reddragon_honten' })],
);
