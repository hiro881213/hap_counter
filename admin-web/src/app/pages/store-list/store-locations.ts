import type { HttpClient } from '@angular/common/http';
import { catchError, map, of } from 'rxjs';
import { loadLocations, locationLevel, type LocationInfo } from '../../shared/location-catalog';
import { buildLocationHierarchy, type LocationNode } from '../../shared/location-hierarchy';
import { compareRomajiReading } from './romaji-kana';
import type { HappingBar } from './store-record';
import { isInRegion, type StoreRegion } from './store-region';

export interface StoreLocations {
  readonly regions: readonly LocationNode[];
  /** 地区の場所ID→[地方, 都道府県, 地区]。地方ごとに、都道府県→地区をそれぞれ識別子の読みの五十音順に並べる。 */
  readonly districtPaths: ReadonlyMap<string, readonly string[]>;
  readonly hasDistrict: boolean;
}

export function buildStoreLocations(locations: readonly LocationInfo[]): StoreLocations {
  const { roots } = buildLocationHierarchy(locations);
  const regions = roots.filter(node => node.level === 'region');
  const districtPaths = new Map<string, readonly string[]>();
  for (const region of regions) {
    for (const prefecture of byReading(region.children)) {
      for (const district of byReading(prefecture.children)) {
        districtPaths.set(district.location.identifierId, [
          region.location.name,
          prefecture.location.name,
          district.location.name,
        ]);
      }
    }
  }
  return { regions, districtPaths, hasDistrict: locations.some(location => locationLevel(location) === 'district') };
}

/** 場所マスタを取得できなくても一覧は表示できるよう、失敗したときは null を返す。 */
export function loadStoreLocations(http: HttpClient) {
  return loadLocations(http).pipe(
    map(buildStoreLocations),
    catchError(() => of(null)),
  );
}

/** 選んだ地方の地区にある店舗だけに絞り、店舗を並べる画面で共通の順にする。 */
export function storesInRegion(
  stores: readonly HappingBar[],
  locations: StoreLocations | null,
  region: StoreRegion,
): readonly HappingBar[] {
  return sortStores(
    stores.filter(store => isInRegion(locations, store.locationId, region)),
    locations,
  );
}

/**
 * BBS解析が有効な店舗を先に、無効な店舗を後に並べ、それぞれを都道府県→地区の読みの順（districtPaths の順）にする。
 * 地区が分からない店舗は同じ解析有無の中で最後にし、同じ地区の中は一覧APIの順（店舗名順）を保つ。
 */
function sortStores(records: readonly HappingBar[], locations: StoreLocations | null): readonly HappingBar[] {
  const districtOrder = new Map([...(locations?.districtPaths.keys() ?? [])].map((id, index) => [id, index]));
  const placeOrder = (bar: HappingBar) =>
    (bar.locationId ? districtOrder.get(bar.locationId) : undefined) ?? Number.MAX_SAFE_INTEGER;
  return [...records].sort(
    (a, b) => Number(!!b.bbsAnalysisEnabled) - Number(!!a.bbsAnalysisEnabled) || placeOrder(a) - placeOrder(b),
  );
}

function byReading(nodes: readonly LocationNode[]): LocationNode[] {
  return [...nodes].sort((a, b) => compareRomajiReading(a.location.identifier, b.location.identifier));
}
