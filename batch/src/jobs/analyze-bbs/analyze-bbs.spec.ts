import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeBbs } from './analyze-bbs.ts';

const storeId = '550e8400-e29b-41d4-a716-446655440000';
const hpBbsUrl = 'https://example.org/bbs';

test('指定店舗が RED_DRAGON_HONTEN の場合にその店舗の掲示板へアクセスする', async (t) => {
  const fetchStores = t.mock.fn(async (url: RequestInfo | URL) => {
    assert.equal(new URL(String(url)).pathname, '/api/admin/happing-bars');
    return Response.json([
      { id: 'other', identifier: 'RED_DRAGON_HONTEN', hpBbsUrl: 'https://example.org/other' },
      { id: storeId, identifier: 'RED_DRAGON_HONTEN', hpBbsUrl },
    ]);
  });
  const accessBbs = t.mock.fn(async (_url: string) => 200);

  await analyzeBbs(storeId.toUpperCase(), fetchStores, accessBbs);

  assert.deepEqual(accessBbs.mock.calls.map(({ arguments: args }) => args), [[hpBbsUrl]]);
});

test('対象外の識別子なら掲示板へアクセスしない', async (t) => {
  const accessBbs = t.mock.fn(async () => 200);
  for (const identifier of ['RED_DRAGON', 'red_dragon_honten', 'OTHER', null]) {
    const fetchStores = async () => Response.json([{ id: storeId, identifier, hpBbsUrl }]);
    await analyzeBbs(storeId, fetchStores, accessBbs);
  }
  assert.equal(accessBbs.mock.callCount(), 0);
});

test('店舗が存在しない場合と対象店舗の掲示板URLがない場合は失敗する', async (t) => {
  const accessBbs = t.mock.fn(async () => 200);

  await assert.rejects(analyzeBbs(storeId, async () => Response.json([]), accessBbs), /見つかりません/);
  const fetchStores = async () => Response.json([{ id: storeId, identifier: 'RED_DRAGON_HONTEN' }]);
  await assert.rejects(analyzeBbs(storeId, fetchStores, accessBbs), /設定されていません/);
  assert.equal(accessBbs.mock.callCount(), 0);
});
