import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchRedDragonHonten2 } from './red-dragon-honten-2.ts';
import { requestedQuery } from './visit-firestore-testing.ts';

// 取得日付・投稿Noでの絞り込みと投稿の変換は visit-firestore.spec.ts で確認する。
test('visit-announcement の Firestore から、本店の投稿だけを取得する', async () => {
  assert.deepEqual(await requestedQuery(fetchRedDragonHonten2, { targetDate: '2026-12-16' }), {
    url: 'https://firestore.googleapis.com/v1/projects/visit-announcement/databases/(default)/documents:runQuery',
    filters: [
      ['store', 'EQUAL', 'reddragon_honten'],
      ['timestamp', 'GREATER_THAN_OR_EQUAL', '2026-12-15T20:00:00.000Z'],
      ['timestamp', 'LESS_THAN', '2026-12-16T20:00:00.000Z'],
    ],
    limit: undefined,
  });
});
