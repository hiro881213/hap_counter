import type { components } from '../../../../../api-types/schema';

export type HappingBar = Readonly<components['schemas']['HappingBarInfo']>;

export type BbsPost = Readonly<components['schemas']['BbsPostInfo']>;

export type BbsVisit = Readonly<components['schemas']['BbsVisitInfo']>;

export type BbsPostDateType = components['schemas']['BbsPostDateType'];

export const happingBarsUrl = '/api/admin/happing-bars';

/** 店舗のBBS投稿1件のURL。削除と来店情報の保存で使う。 */
export function bbsPostUrl(storeId: string | null, postId: string): string {
  return `${happingBarsUrl}/${storeId}/posts/${postId}`;
}
