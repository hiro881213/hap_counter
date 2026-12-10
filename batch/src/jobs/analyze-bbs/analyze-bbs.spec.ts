import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeBbs } from './analyze-bbs.ts';

const storeId = '550e8400-e29b-41d4-a716-446655440000';
const hpBbsUrl = 'https://example.org/bbs';

test('指定店舗が RED_DRAGON_HONTEN の場合にその店舗の掲示板へアクセスする', async (t) => {
  const request = t.mock.fn(async (url: RequestInfo | URL, options?: RequestInit) => {
    if (options?.method === 'POST') {
      assert.equal(new URL(String(url)).pathname, `/api/admin/happing-bars/${storeId}/bbs-analytics-results`);
      assert.equal(options.body, '{"resultStatus":"SUCCESS"}');
      return new Response(null, { status: 201 });
    }
    assert.equal(new URL(String(url)).pathname, '/api/admin/happing-bars');
    return Response.json([
      { id: 'other', identifier: 'RED_DRAGON_HONTEN', hpBbsUrl: 'https://example.org/other' },
      { id: storeId, identifier: 'RED_DRAGON_HONTEN', hpBbsUrl },
    ]);
  });
  const accessBbs = t.mock.fn(async (_url: string) => 200);

  await analyzeBbs(storeId.toUpperCase(), request, accessBbs);

  assert.deepEqual(accessBbs.mock.calls.map(({ arguments: args }) => args), [[hpBbsUrl]]);
  assert.equal(request.mock.callCount(), 2);
});

test('対象外の識別子なら掲示板へアクセスしない', async (t) => {
  const accessBbs = t.mock.fn(async () => 200);
  for (const identifier of ['RED_DRAGON', 'red_dragon_honten', 'OTHER', null]) {
    const fetchStores = t.mock.fn(async () => Response.json([{ id: storeId, identifier, hpBbsUrl }]));
    await analyzeBbs(storeId, fetchStores, accessBbs);
    assert.equal(fetchStores.mock.callCount(), 1);
  }
  assert.equal(accessBbs.mock.callCount(), 0);
});

test('店舗が存在しない場合は結果を保存しない', async (t) => {
  const accessBbs = t.mock.fn(async () => 200);
  const request = t.mock.fn(async () => Response.json([]));

  await assert.rejects(analyzeBbs(storeId, request, accessBbs), /見つかりません/);
  assert.equal(request.mock.callCount(), 1);
  assert.equal(accessBbs.mock.callCount(), 0);
});

test('掲示板へのアクセス失敗とURL未設定は ERROR を保存して失敗を返す', async (t) => {
  for (const url of [hpBbsUrl, undefined]) {
    const request = t.mock.fn(async (_url: RequestInfo | URL, options?: RequestInit) =>
      options?.method === 'POST'
        ? new Response(null, { status: 201 })
        : Response.json([{ id: storeId, identifier: 'RED_DRAGON_HONTEN', hpBbsUrl: url }]),
    );
    const accessBbs = t.mock.fn(async () => { throw new Error('HTTP 404'); });

    await assert.rejects(analyzeBbs(storeId, request, accessBbs), url ? /HTTP 404/ : /設定されていません/);
    assert.deepEqual(request.mock.calls.slice(1).map(({ arguments: args }) => args[1]?.body), [
      '{"resultStatus":"ERROR"}',
    ]);
    assert.equal(accessBbs.mock.callCount(), url ? 1 : 0);
  }
});

test('SUCCESS の保存が失敗しても ERROR を追加送信しない', async (t) => {
  const request = t.mock.fn(async (_url: RequestInfo | URL, options?: RequestInit) =>
    options?.method === 'POST'
      ? new Response(null, { status: 500 })
      : Response.json([{ id: storeId, identifier: 'RED_DRAGON_HONTEN', hpBbsUrl }]),
  );

  await assert.rejects(analyzeBbs(storeId, request, async () => 200), /保存できませんでした.*HTTP 500/);
  assert.deepEqual(request.mock.calls.slice(1).map(({ arguments: args }) => args[1]?.body), [
    '{"resultStatus":"SUCCESS"}',
  ]);
});
