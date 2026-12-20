import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchKuroneko, parseKuroneko } from './kuroneko.ts';
import { requestedQuery } from './visit-firestore-testing.ts';

// 取得日付・投稿Noでの絞り込みと投稿の変換は visit-firestore.spec.ts で確認する。
test('nemovisit-8f90e の Firestore から、店舗で絞り込まずに投稿を取得する', async () => {
  assert.deepEqual(await requestedQuery(fetchKuroneko, {}), {
    url: 'https://firestore.googleapis.com/v1/projects/nemovisit-8f90e/databases/(default)/documents:runQuery',
    filters: undefined,
    limit: 20,
  });
});

const visit = (name: string, gender: string, venue?: string) => ({
  document: {
    fields: {
      name: { stringValue: name },
      gender: { stringValue: gender },
      comment: { stringValue: '伺います' },
      timestamp: { timestampValue: '2026-12-19T18:21:13.329Z' },
      ...(venue && { visitVenue: { stringValue: venue }, venue: { stringValue: venue } }),
    },
  },
});

test('くろねこ・しろねこ（昼）・来店先のない投稿を対象とし、朝のお知らせと除外投稿者を対象外とする', () => {
  const json = JSON.stringify([
    visit('くろ', 'male', 'kuroneko'),
    visit('しろ', 'female', 'shironeko'),
    visit('来店先なし', 'couple'),
    visit('お店からのお知らせ', 'staff_announcement'),
    visit('スタッフ', 'male', 'kuroneko'),
  ]);
  assert.deepEqual(
    parseKuroneko(json, ['スタッフ']).map(({ authorName, authorType }) => [authorName, authorType]),
    [
      ['くろ', 'MAN'],
      ['しろ', 'WOMAN'],
      ['来店先なし', 'CAPPLE'],
    ],
  );
});
