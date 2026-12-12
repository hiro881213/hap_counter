import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeBbs } from './analyze-bbs.ts';

const storeId = '550e8400-e29b-41d4-a716-446655440000';
const noRecentSuccess = { hasRecentSuccess: async () => false };
const hpBbsUrl = 'https://example.org/bbs';

test('指定店舗が RED_DRAGON_HONTEN の場合にその店舗の掲示板へアクセスする', async t => {
  const request = t.mock.fn(async (url: RequestInfo | URL) => {
    assert.equal(new URL(String(url)).pathname, '/api/admin/happing-bars');
    return Response.json([
      { id: 'other', identifier: 'RED_DRAGON_HONTEN', hpBbsUrl: 'https://example.org/other' },
      { id: storeId, identifier: 'RED_DRAGON_HONTEN', hpBbsUrl },
    ]);
  });
  const accessBbs = t.mock.fn(async (_url: string) => '<p>掲示板</p>');

  const saveResult = t.mock.fn(async () => {
    assert.equal(accessBbs.mock.callCount(), 1);
  });

  const html = await analyzeBbs(storeId.toUpperCase(), { ...noRecentSuccess, request, accessBbs, saveResult });

  assert.equal(html, '<p>掲示板</p>');

  assert.deepEqual(
    accessBbs.mock.calls.map(({ arguments: args }) => args),
    [[hpBbsUrl]],
  );
  assert.equal(request.mock.callCount(), 1);
  assert.deepEqual(
    saveResult.mock.calls.map(({ arguments: args }) => args),
    [[storeId, 'SUCCESS']],
  );
});

test('対象外の識別子なら掲示板へアクセスしない', async t => {
  const accessBbs = t.mock.fn(async () => '<p>掲示板</p>');
  const saveResult = t.mock.fn(async () => {});
  for (const identifier of ['RED_DRAGON', 'red_dragon_honten', 'OTHER', null]) {
    const fetchStores = t.mock.fn(async () => Response.json([{ id: storeId, identifier, hpBbsUrl }]));
    await analyzeBbs(storeId, { ...noRecentSuccess, request: fetchStores, accessBbs, saveResult });
    assert.equal(fetchStores.mock.callCount(), 1);
  }
  assert.equal(accessBbs.mock.callCount(), 0);
  assert.equal(saveResult.mock.callCount(), 0);
});

test('店舗が存在しない場合は結果を保存しない', async t => {
  const accessBbs = t.mock.fn(async () => '<p>掲示板</p>');
  const request = t.mock.fn(async () => Response.json([]));
  const saveResult = t.mock.fn(async () => {});

  await assert.rejects(analyzeBbs(storeId, { ...noRecentSuccess, request, accessBbs, saveResult }), /見つかりません/);
  assert.equal(request.mock.callCount(), 1);
  assert.equal(accessBbs.mock.callCount(), 0);
  assert.equal(saveResult.mock.callCount(), 0);
});

test('掲示板へのアクセス失敗とURL未設定は ERROR を保存して失敗を返す', async t => {
  for (const url of [hpBbsUrl, undefined]) {
    const request = async () => Response.json([{ id: storeId, identifier: 'RED_DRAGON_HONTEN', hpBbsUrl: url }]);
    const saveResult = t.mock.fn(async () => {});
    const accessBbs = t.mock.fn(async () => {
      throw new Error('HTTP 404');
    });

    await assert.rejects(
      analyzeBbs(storeId, { ...noRecentSuccess, request, accessBbs, saveResult }),
      url ? /HTTP 404/ : /設定されていません/,
    );
    assert.deepEqual(
      saveResult.mock.calls.map(({ arguments: args }) => args),
      [[storeId, 'ERROR']],
    );
    assert.equal(accessBbs.mock.callCount(), url ? 1 : 0);
  }
});

test('SUCCESS の保存が失敗しても ERROR を保存しない', async t => {
  const request = async () => Response.json([{ id: storeId, identifier: 'RED_DRAGON_HONTEN', hpBbsUrl }]);
  const saveResult = t.mock.fn(async () => {
    throw new Error('DB error');
  });

  await assert.rejects(
    analyzeBbs(storeId, { ...noRecentSuccess, request, accessBbs: async () => '<p>掲示板</p>', saveResult }),
    /保存できませんでした.*DB error/,
  );
  assert.deepEqual(
    saveResult.mock.calls.map(({ arguments: args }) => args),
    [[storeId, 'SUCCESS']],
  );
});

test('指定店舗が直近に成功していれば店舗取得・掲示板アクセス・結果保存を省略する', async t => {
  const request = t.mock.fn(async () => Response.json([]));
  const accessBbs = t.mock.fn(async () => '<p>掲示板</p>');
  const saveResult = t.mock.fn(async () => {});
  const hasRecentSuccess = t.mock.fn(async (id: string) => id === storeId);

  await analyzeBbs(storeId.toUpperCase(), { request, accessBbs, saveResult, hasRecentSuccess });

  assert.deepEqual(
    hasRecentSuccess.mock.calls.map(({ arguments: args }) => args),
    [[storeId]],
  );
  assert.equal(request.mock.callCount(), 0);
  assert.equal(accessBbs.mock.callCount(), 0);
  assert.equal(saveResult.mock.callCount(), 0);
});

test('スキップを無効にすると直近の成功を照会せず解析結果を保存する', async t => {
  const hasRecentSuccess = t.mock.fn(async () => true);
  const saveResult = t.mock.fn(async () => {});
  const html = await analyzeBbs(storeId, {
    skipRecentSuccess: false,
    request: async () => Response.json([{ id: storeId, identifier: 'RED_DRAGON_HONTEN', hpBbsUrl }]),
    accessBbs: async () => '<p>掲示板</p>',
    saveResult,
    hasRecentSuccess,
  });

  assert.equal(hasRecentSuccess.mock.callCount(), 0);
  assert.equal(html, '<p>掲示板</p>');
  assert.deepEqual(
    saveResult.mock.calls.map(({ arguments: args }) => args),
    [[storeId, 'SUCCESS']],
  );
});
