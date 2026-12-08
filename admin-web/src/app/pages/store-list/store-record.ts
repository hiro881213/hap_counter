import type { StoreDetails } from './store-dialog/store-dialog';

export interface HappingBar extends StoreDetails {
  readonly id: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export const happingBarsUrl = '/api/admin/happing-bars';
