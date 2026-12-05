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
}

export interface CreateLocationRequest {
  readonly name: string;
  readonly identifier: string;
  readonly majorCategoryId?: string;
  readonly middleCategoryId?: string;
}
