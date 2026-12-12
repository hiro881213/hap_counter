import type { components } from '../../../../api-types/schema';
import type { HttpClient } from '@angular/common/http';

export const locationsUrl = '/api/admin/locations';

export type LocationLevel = 'region' | 'prefecture' | 'district';

export type LocationInfo = Readonly<components['schemas']['LocationInfo']>;
export type UpdateLocationRequest = Readonly<components['schemas']['UpdateLocationRequest']>;
export type CreateLocationRequest = Readonly<components['schemas']['CreateLocationRequest']>;

export function loadLocations(http: HttpClient) {
  return http.get<readonly LocationInfo[]>(locationsUrl);
}

export function locationLevel(location: LocationInfo): LocationLevel {
  if (location.minorCategoryId != null) return 'district';
  return location.middleCategoryId != null ? 'prefecture' : 'region';
}
