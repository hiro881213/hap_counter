import { describe, expect, it } from 'vitest';
import { district, kanagawa, prefecture, region, ueno, yokohama } from '../../testing/location-fixtures';
import { buildStoreLocations } from './store-locations';

describe('buildStoreLocations', () => {
  it('orders prefectures and then districts by the reading of their identifiers', () => {
    // 場所の並び（東京都→新宿→上野→神奈川県→横浜）ではなく、かながわ→とうきょう、うえの→しんじゅくの順にする。
    const { districtPaths } = buildStoreLocations([region, prefecture, district, ueno, kanagawa, yokohama]);

    expect([...districtPaths.values()]).toEqual([
      ['関東', '神奈川県', '横浜'],
      ['関東', '東京都', '上野'],
      ['関東', '東京都', '新宿'],
    ]);
  });
});
