import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { fetchVisitFirestore, fieldFilter, firestoreQueryUrl, parseVisitFirestore } from './visit-firestore.ts';

const queryUrl = firestoreQueryUrl('visit-announcement');
// 同じコレクションに他店の投稿も入っているため、店舗で絞り込む。
const storeFilters = [fieldFilter('store', 'EQUAL', { stringValue: 'reddragon_honten' })];

export const fetchRedDragonHonten2 = (access: AccessBbs, range: AnalysisRange): Promise<string[]> =>
  fetchVisitFirestore(access, queryUrl, storeFilters, range);

export const parseRedDragonHonten2 = (json: string, excludedAuthors: readonly string[]): BbsPost[] =>
  parseVisitFirestore(json, excludedAuthors);
