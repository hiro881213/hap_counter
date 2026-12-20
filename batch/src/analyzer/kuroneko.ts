import { createVisitFirestore } from './visit-firestore.ts';

// しろねこ（昼）と共通の掲示板で、visits コレクションには両店の投稿だけが入る。どちらへの投稿も対象とし、絞り込まない。
export const { fetch: fetchKuroneko, parse: parseKuroneko } = createVisitFirestore('nemovisit-8f90e');
