import { locationLevel, type LocationInfo } from '../../shared/location-catalog';
import { buildLocationHierarchy, type LocationNode } from '../../shared/location-hierarchy';

export interface StoreLocations {
  readonly regions: readonly LocationNode[];
  /** 地区の場所ID→[地方, 都道府県, 地区]。場所管理と同じく、都道府県→地区の順に並ぶ。 */
  readonly districtPaths: ReadonlyMap<string, readonly string[]>;
  readonly hasDistrict: boolean;
}

export function buildStoreLocations(locations: readonly LocationInfo[]): StoreLocations {
  const { roots } = buildLocationHierarchy(locations);
  const regions = roots.filter(node => node.level === 'region');
  const districtPaths = new Map<string, readonly string[]>();
  for (const region of regions) {
    for (const prefecture of region.children) {
      for (const district of prefecture.children) {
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
