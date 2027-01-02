import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeVisitors } from '../service/analyze-visitors.ts';
import { fetchScarletTokyo, parseScarletTokyo } from './scarlet-tokyo.ts';

const comment = (fields: object = {}) => ({
  PK: 'THREAD#2027-01-02',
  commentId: 'c-01MBB6V5N0CZWRS80YSK4C7TBK',
  name: 'ザキ',
  gender: 'MALE',
  body: 'これから行きます！',
  createdAt: '2027-01-02T12:43:55.936Z',
  isStaffReply: false,
  ...fields,
});
const commentsJson = (...data: object[]) => JSON.stringify({ success: true, data });

test('前日・今日・翌日の来店予告を、日本時間の5:00区切りで取得する', async () => {
  const fetched = async (now: string, targetDate?: string) => {
    const urls: string[] = [];
    const access = async (href: string) => {
      urls.push(href);
      return `page ${urls.length}`;
    };
    const pages = await fetchScarletTokyo(new URL('https://scarlet.tokyo/'), access, { targetDate }, new Date(now));
    assert.deepEqual(
      pages,
      urls.map((_, index) => `page ${index + 1}`),
    );
    return urls.map(href => href.replace('https://scarlet.tokyo/api/comments?date=', ''));
  };
  assert.deepEqual(await fetched('2027-01-01T04:59:59+09:00'), ['2026-12-30', '2026-12-31', '2027-01-01']);
  assert.deepEqual(await fetched('2027-01-01T05:00:00+09:00'), ['2026-12-31', '2027-01-01', '2027-01-02']);
  assert.deepEqual(await fetched('2027-01-01T12:00:00+09:00', '2026-12-20'), ['2026-12-20']);
});

test('スレッドの日付を来店日とし、店舗の投稿と返信、除外投稿者を除いた来店予告を返す', () => {
  const json = commentsJson(
    comment(),
    comment({ name: 'STAFF', gender: undefined, isStaffReply: true, parentCommentId: 'c-1' }),
    comment({ name: 'スカーレットSTAFF', body: '本日はイベント開催' }),
    comment({ name: 'ザキ', body: '補足です', parentCommentId: 'c-1' }),
    comment({ name: '宣伝の人' }),
    // 前の日に投稿された来店予告も、スレッドの日付の来店とする。
    comment({ name: 'みのり', gender: 'FEMALE', body: '昼に\n行きます', createdAt: '2026-12-30T22:11:51.142Z' }),
    comment({ name: 'K', gender: undefined, createdAt: '2026-12-30T22:11:51.143Z' }),
  );
  const { events, posts } = parseScarletTokyo(json, ['宣伝']);
  assert.deepEqual(events, [{ internalNo: '20270102', visitDate: '2027-01-02' }]);
  assert.deepEqual(posts[0], {
    internalNo: String(Date.parse('2027-01-02T12:43:55.936Z')),
    postedAt: new Date('2027-01-02T21:43:55.936+09:00'),
    authorName: 'ザキ',
    authorType: 'MAN',
    title: '',
    content: 'これから行きます！',
    eventNo: '20270102',
  });
  assert.deepEqual(
    posts.slice(1).map(({ authorName, authorType, content }) => [authorName, authorType, content]),
    [
      ['みのり', 'WOMAN', '昼に\n行きます'],
      ['K', 'OTHER', 'これから行きます！'],
    ],
  );
});

test('前日に「明日」と書いた来店予告も、スレッドの日付の来店として人数を数える', async () => {
  const { events, posts } = parseScarletTokyo(
    commentsJson(
      comment({ body: '明日夜伺います。', createdAt: '2027-01-01T12:00:00.000Z' }),
      comment({ gender: 'FEMALE', body: '今から女2人でいきます' }),
    ),
    [],
  );
  const { male, female, review } = await analyzeVisitors({
    dryRun: true,
    findPosts: async () =>
      posts.map(post => ({
        ...post,
        id: post.internalNo,
        storeId: 'store',
        createdAt: new Date(),
        eventDate: events[0].visitDate,
      })),
  });
  assert.deepEqual([male, female, review], [1, 2, []]);
});

test('来店予告がない日は投稿なしとし、形式が違う場合は失敗とする', () => {
  assert.deepEqual(parseScarletTokyo(commentsJson(), []), { events: [], posts: [] });
  assert.throws(() => parseScarletTokyo('{"success":false,"error":"x"}', []), /投稿データの形式が不正です/);
  assert.throws(() => parseScarletTokyo(commentsJson({ name: 'ザキ' }), []), /投稿データの形式が不正です/);
  assert.throws(() => parseScarletTokyo(commentsJson(comment({ PK: 'THREAD#special' })), []), /来店日が取得できません/);
  assert.throws(() => parseScarletTokyo(commentsJson(comment({ createdAt: '' })), []), /掲示板内番号が不正です/);
});
