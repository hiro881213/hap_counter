import { afterEach, describe, expect, it, vi } from 'vitest';
import { district, prefecture, region } from '../../testing/location-fixtures';
import { buildStoreLocations } from './store-locations';
import { isInRegion, loadStoreRegion, regionOf, saveStoreRegion, storeRegionStorageKey } from './store-region';

describe('store region', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(storeRegionStorageKey);
  });

  it('loads the saved region and falls back to Kansai if nothing valid is saved', () => {
    expect(loadStoreRegion()).toBe('関西');

    saveStoreRegion('関東');
    expect(localStorage.getItem(storeRegionStorageKey)).toBe('関東');
    expect(loadStoreRegion()).toBe('関東');

    localStorage.setItem(storeRegionStorageKey, '九州');
    expect(loadStoreRegion()).toBe('関西');
  });

  it('keeps working if the browser storage cannot be used', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(loadStoreRegion()).toBe('関西');
    expect(() => saveStoreRegion('関東')).not.toThrow();
  });

  it('finds the region of a district and nothing for an unknown or missing location', () => {
    const locations = buildStoreLocations([region, prefecture, district]);

    expect(regionOf(locations, district.identifierId)).toBe('関東');
    expect(regionOf(locations, 'unknown')).toBeUndefined();
    expect(regionOf(locations, null)).toBeUndefined();
    expect(regionOf(null, district.identifierId)).toBeUndefined();
  });

  it('includes stores in the selected region and stores whose region is unknown', () => {
    const locations = buildStoreLocations([region, prefecture, district]);

    expect(isInRegion(locations, district.identifierId, '関東')).toBe(true);
    expect(isInRegion(locations, district.identifierId, '関西')).toBe(false);
    expect(isInRegion(locations, null, '関西')).toBe(true);
    expect(isInRegion(locations, 'unknown', '関東')).toBe(true);
    expect(isInRegion(null, district.identifierId, '関西')).toBe(true);
  });
});
