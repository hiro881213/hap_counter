import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { fetchVisitFirestore, firestoreQueryUrl, parseVisitFirestore } from './visit-firestore.ts';

// しろねこ（昼）と共通の掲示板で、visits コレクションには両店の投稿が入る。どちらへの投稿も対象とする。
const queryUrl = firestoreQueryUrl('nemovisit-8f90e');

/**
 * 取得日付を指定した場合はその日の全投稿、登録済みの最大の投稿Noを指定した場合はそれより新しい全投稿、
 * どちらもない場合は最新の投稿を返す。
 */
export const fetchKuroneko = (access: AccessBbs, range: AnalysisRange): Promise<string[]> =>
  fetchVisitFirestore(access, queryUrl, [], range);

export const parseKuroneko = (json: string, excludedAuthors: readonly string[]): BbsPost[] =>
  parseVisitFirestore(json, excludedAuthors);
