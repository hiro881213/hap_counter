import type { HttpClient } from '@angular/common/http';
import { catchError, map, of } from 'rxjs';
import { loadLocations, locationLevel, type LocationInfo } from '../../shared/location-catalog';
import { buildLocationHierarchy, type LocationNode } from '../../shared/location-hierarchy';
import { compareRomajiReading } from './romaji-kana';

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

function byReading(nodes: readonly LocationNode[]): LocationNode[] {
  return [...nodes].sort((a, b) => compareRomajiReading(a.location.identifier, b.location.identifier));
}
