import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeBbs } from './analyze-bbs.ts';

const id = '550e8400-e29b-41d4-a716-446655440000';
const identifier = 'RED_DRAGON_HONTEN';
const hpBbsUrl = 'https://example.org/bbs';
const store = { id, identifier, hpBbsUrl, recentlyExecuted: false };

test('指定店舗だけを取得し、解析後もHTMLの原文を返す', async t => {
  const html = '<P class="post">掲示板 &amp; 投稿</P>';
  const findStore = t.mock.fn(async () => store);
  const accessBbs = t.mock.fn(async () => html);
  const saveResult = t.mock.fn(async () => {
    assert.equal(accessBbs.mock.callCount(), 1);
  });
  assert.equal(await analyzeBbs(id.toUpperCase(), { findStore, accessBbs, saveResult }), html);
  assert.deepEqual(
    findStore.mock.calls.map(c => c.arguments),
    [[id]],
  );
  assert.deepEqual(
    accessBbs.mock.calls.map(c => c.arguments),
    [[hpBbsUrl]],
  );
  assert.deepEqual(
    saveResult.mock.calls.map(c => c.arguments),
    [[id, 'SUCCESS', identifier]],
  );
});

test('対象外の識別子・存在しない店舗はアクセスも保存もしない', async t => {
  const accessBbs = t.mock.fn(async () => '');
  const saveResult = t.mock.fn(async () => {});
  for (const identifier of ['RED_DRAGON', 'red_dragon_honten', 'OTHER', null]) {
    await analyzeBbs(id, { findStore: async () => ({ ...store, identifier }), accessBbs, saveResult });
  }
  await assert.rejects(analyzeBbs(id, { findStore: async () => undefined, accessBbs, saveResult }), /見つかりません/);
  assert.equal(accessBbs.mock.callCount(), 0);
  assert.equal(saveResult.mock.callCount(), 0);
});

test('URL未設定・非対応URL・通信失敗・空の掲示板は ERROR を1件保存する', async t => {
  for (const [url, error] of [
    [undefined, /設定されていません/],
    ['file:///tmp/bbs', /対応していない/],
    [hpBbsUrl, /HTTP 404/],
    [hpBbsUrl + '/empty', /HTMLが空/],
  ] as const) {
    const accessBbs = t.mock.fn(async () => {
      if (url === hpBbsUrl) throw new Error('HTTP 404');
      return ' <!-- empty --> ';
    });
    const saveResult = t.mock.fn(async () => {});
    await assert.rejects(
      analyzeBbs(id, { findStore: async () => ({ ...store, hpBbsUrl: url }), accessBbs, saveResult }),
      error,
    );
    assert.equal(accessBbs.mock.callCount(), url?.startsWith('https:') ? 1 : 0);
    assert.deepEqual(
      saveResult.mock.calls.map(c => c.arguments),
      [[id, 'ERROR', identifier]],
    );
  }
});

test('SUCCESS の保存が失敗しても ERROR を保存しない', async t => {
  const saveResult = t.mock.fn(async () => {
    throw new Error('DB error');
  });
  await assert.rejects(
    analyzeBbs(id, { findStore: async () => store, accessBbs: async () => '<p>掲示板</p>', saveResult }),
    /保存できませんでした.*DB error/,
  );
  assert.deepEqual(
    saveResult.mock.calls.map(c => c.arguments),
    [[id, 'SUCCESS', identifier]],
  );
});

test('店舗取得後、3分未満なら解析処理の選択前にスキップし、false なら実行する', async t => {
  const accessBbs = t.mock.fn(async () => '<p>掲示板</p>');
  const saveResult = t.mock.fn(async () => {});
  const recent = { ...store, recentlyExecuted: true };
  await analyzeBbs(id, { findStore: async () => ({ ...recent, hpBbsUrl: null }), accessBbs, saveResult });
  assert.equal(saveResult.mock.callCount(), 0);
  await analyzeBbs(id, { findStore: async () => recent, accessBbs, saveResult, skipRecentSuccess: false });
  assert.equal(accessBbs.mock.callCount(), 1);
  assert.equal(saveResult.mock.callCount(), 1);
});

test('解析と履歴保存の両方が失敗した場合に両方の原因を残す', async () => {
  await assert.rejects(
    analyzeBbs(id, {
      findStore: async () => store,
      accessBbs: async () => {
        throw new Error('HTTP 503');
      },
      saveResult: async () => {
        throw new Error('DB error');
      },
    }),
    /HTTP 503.*DB error/,
  );
});
