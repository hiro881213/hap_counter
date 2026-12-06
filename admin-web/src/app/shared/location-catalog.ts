import type { HttpClient } from '@angular/common/http';

export const locationsUrl = '/api/admin/locations';

export type LocationLevel = 'region' | 'prefecture' | 'district';

export interface LocationInfo {
  readonly identifierId: string;
  readonly majorCategoryId: string;
  readonly middleCategoryId?: string | null;
  readonly minorCategoryId?: string | null;
  readonly name: string;
  readonly identifier: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly storeCount?: number;
}

export interface UpdateLocationRequest {
  readonly name: string;
  readonly identifier: string;
}

export interface CreateLocationRequest extends UpdateLocationRequest {
  readonly majorCategoryId?: string;
  readonly middleCategoryId?: string;
}

export function loadLocations(http: HttpClient) {
  return http.get<readonly LocationInfo[]>(locationsUrl);
}

export function locationLevel(location: LocationInfo): LocationLevel {
  if (location.minorCategoryId != null) return 'district';
  return location.middleCategoryId != null ? 'prefecture' : 'region';
}
