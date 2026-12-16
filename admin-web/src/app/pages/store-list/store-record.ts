import type { components } from '../../../../../api-types/schema';

export type HappingBar = Readonly<components['schemas']['HappingBarInfo']>;

export type BbsPost = Readonly<components['schemas']['BbsPostInfo']>;

export type BbsPostDateType = components['schemas']['BbsPostDateType'];

export const happingBarsUrl = '/api/admin/happing-bars';
