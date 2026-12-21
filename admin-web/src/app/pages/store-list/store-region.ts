import type { StoreLocations } from './store-locations';

export const storeRegions = ['関西', '関東'] as const;
export type StoreRegion = (typeof storeRegions)[number];

const defaultStoreRegion: StoreRegion = '関西';
/** 直前に選んだ地方を保存し、次に店舗一覧を開いたときの初期選択にする。 */
export const storeRegionStorageKey = 'hap-counter.store-list.region';

export function isStoreRegion(value: unknown): value is StoreRegion {
  return storeRegions.some(region => region === value);
}

/** 地区の場所から地方を返す。地区が分からないときは undefined。 */
export function regionOf(locations: StoreLocations | null, locationId: string | null | undefined): string | undefined {
  return locationId ? locations?.districtPaths.get(locationId)?.[0] : undefined;
}

/**
 * 店舗の地区が選んだ地方にあるかを返す。地方が分からない店舗は、編集で直せるようどちらの地方でも含める。
 */
export function isInRegion(locations: StoreLocations | null, locationId: string | null | undefined, region: StoreRegion) {
  const storeRegion = regionOf(locations, locationId);
  return !isStoreRegion(storeRegion) || storeRegion === region;
}

/** 保存がない、または読めない・想定外の値のときは関西にする。 */
export function loadStoreRegion(): StoreRegion {
  try {
    const saved = localStorage.getItem(storeRegionStorageKey);
    return isStoreRegion(saved) ? saved : defaultStoreRegion;
  } catch {
    return defaultStoreRegion;
  }
}

export function saveStoreRegion(region: StoreRegion): void {
  try {
    localStorage.setItem(storeRegionStorageKey, region);
  } catch {
    // 保存できないブラウザでも、画面での切り替えは続ける。
  }
}
