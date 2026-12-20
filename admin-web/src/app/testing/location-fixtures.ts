import type { LocationInfo } from '../shared/location-catalog';

export const fixtureTimestamp = '2026-01-15T03:04:05Z';

const baseLocation = {
  createdAt: fixtureTimestamp,
  updatedAt: fixtureTimestamp,
  majorCategoryId: 'major-kanto',
};

export const region: LocationInfo = {
  ...baseLocation,
  identifierId: 'region-kanto',
  name: '関東',
  identifier: 'Kanto',
  storeCount: 3,
};

export const prefecture: LocationInfo = {
  ...baseLocation,
  identifierId: 'prefecture-tokyo',
  middleCategoryId: 'middle-tokyo',
  name: '東京都',
  identifier: 'Tokyo',
  storeCount: 3,
};

export const district: LocationInfo = {
  ...baseLocation,
  identifierId: 'district-shinjuku',
  middleCategoryId: 'middle-tokyo',
  minorCategoryId: 'minor-shinjuku',
  name: '新宿',
  identifier: 'Shinjuku',
  storeCount: 3,
};

export const ueno: LocationInfo = {
  ...district,
  identifierId: 'district-ueno',
  minorCategoryId: 'minor-ueno',
  name: '上野',
  identifier: 'Ueno',
};

export const kanagawa: LocationInfo = {
  ...prefecture,
  identifierId: 'prefecture-kanagawa',
  middleCategoryId: 'middle-kanagawa',
  name: '神奈川県',
  identifier: 'Kanagawa',
};

export const yokohama: LocationInfo = {
  ...district,
  identifierId: 'district-yokohama',
  middleCategoryId: 'middle-kanagawa',
  minorCategoryId: 'minor-yokohama',
  name: '横浜',
  identifier: 'Yokohama',
};
