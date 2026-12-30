import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { UncountedPost, VisitorAnalysis } from '../repository/visitor-count-repository.ts';
import { analyzeVisitors } from './analyze-visitors.ts';

const post = (internalNo: string, fields: Partial<UncountedPost> = {}): UncountedPost => ({
  id: `post-${internalNo}`,
  storeId: 'store',
  internalNo,
  authorName: '投稿者',
  authorType: 'MAN',
  title: '',
  content: '行きます',
  postedAt: new Date('2026-12-17T12:00:00+09:00'),
  createdAt: new Date('2026-12-18T12:00:00+09:00'),
  eventDate: null,
  ...fields,
});

test('日本時間の5:00を起点に来店日を決め、読めない投稿は人数なしで保存する', async () => {
  const posts = [
    post('1', { postedAt: new Date('2026-12-17T04:59:59+09:00') }),
    post('2', { postedAt: new Date('2026-12-17T05:00:00+09:00'), authorType: 'CAPPLE' }),
    post('3', { postedAt: null }),
    post('4', { content: '友達と行きます' }),
  ];
  let saved: readonly VisitorAnalysis[] = [];
  const result = await analyzeVisitors({
    findPosts: async () => posts,
    save: async analyses => {
      saved = analyses;
      return analyses.length;
    },
  });
  assert.deepEqual(saved, [
    { postId: 'post-1', visitDate: '2026-12-16', count: { male: 1, female: 0, unknown: 0 } },
    { postId: 'post-2', visitDate: '2026-12-17', count: { male: 1, female: 1, unknown: 0 } },
    { postId: 'post-3', visitDate: '2026-12-18', count: { male: 1, female: 0, unknown: 0 } },
    { postId: 'post-4', visitDate: '2026-12-17', count: null },
  ]);
  assert.deepEqual(result, {
    counted: 3,
    male: 3,
    female: 1,
    unknown: 0,
    review: [{ storeId: 'store', internalNo: '4', reason: '同伴者の可能性' }],
    saved: 4,
  });
});

test('dryRun では保存せず、集計だけを返す', async () => {
  const result = await analyzeVisitors({
    dryRun: true,
    findPosts: async () => [post('1')],
    save: async () => assert.fail('保存しない'),
  });
  assert.equal(result.counted, 1);
  assert.equal(result.saved, 0);
});

test('イベントへの返信は親スレッドの来店日とし、日付の入ったタイトルを除いて数える', async () => {
  const title = 'Re: 12月18日(金)の営業◆昼の部：月一パーティー';
  let saved: readonly VisitorAnalysis[] = [];
  await analyzeVisitors({
    findPosts: async () => [
      post('1', { title, eventDate: '2026-12-18' }),
      post('2', { title, eventDate: '2026-12-18', content: '友達と行きます' }),
      post('3', { title }),
      // 前日に「今日」と書いてあっても、来店日はイベントの開催日にそろえる。
      post('4', { title, eventDate: '2026-12-18', content: '今日夜行きます' }),
    ],
    save: async analyses => {
      saved = analyses;
      return analyses.length;
    },
  });
  assert.deepEqual(saved, [
    { postId: 'post-1', visitDate: '2026-12-18', count: { male: 1, female: 0, unknown: 0 } },
    { postId: 'post-2', visitDate: '2026-12-18', count: null },
    { postId: 'post-3', visitDate: null, count: null },
    { postId: 'post-4', visitDate: '2026-12-18', count: { male: 1, female: 0, unknown: 0 } },
  ]);
});

test('「明日」と曜日の略記の来店日で保存し、決められない投稿は要確認とする', async () => {
  // 2026-12-17 は木曜日。
  let saved: readonly VisitorAnalysis[] = [];
  const result = await analyzeVisitors({
    findPosts: async () => [
      post('1', { content: '明日行きます' }),
      post('2', { title: '金夜' }),
      post('3', { content: '明日行きます', eventDate: '2026-12-18' }),
      post('4', { content: '明日行きます', eventDate: '2026-12-19' }),
      post('5', { title: '金夜か土昼' }),
      post('6', { content: '明日行こうか迷っています' }),
      post('7', { content: '明日行けたら行きます' }),
    ],
    save: async analyses => {
      saved = analyses;
      return analyses.length;
    },
  });
  const man = { male: 1, female: 0, unknown: 0 };
  assert.deepEqual(
    saved.filter(({ count }) => count),
    ['1', '2', '3', '7'].map(no => ({ postId: `post-${no}`, visitDate: '2026-12-18', count: man })),
  );
  // 来店日を1つに決められない投稿は、来店日なしの要確認とする。
  assert.deepEqual(
    saved.filter(({ visitDate }) => !visitDate).map(({ postId }) => postId),
    ['post-4', 'post-5'],
  );
  assert.deepEqual(
    result.review.map(({ internalNo, reason }) => [internalNo, reason]),
    [
      ['4', '別の日の来店の可能性'],
      ['5', '別の日の来店の可能性'],
      ['6', '来店が未定'],
    ],
  );
});
