import { HttpClient } from '@angular/common/http';
import { formatDate } from '@angular/common';
import type { components } from '../../../../../api-types/schema';

export type AnalysisErrorPost = Readonly<components['schemas']['AnalysisErrorPostInfo']>;

export const analysisErrorPostsUrl = '/api/admin/analysis-error-posts';

/** 投稿日付（日本時間5:00切り替え）に投稿された、解析エラーの投稿を全店舗から取得する。 */
export function loadAnalysisErrorPosts(http: HttpClient, date: Date) {
  return http.get<readonly AnalysisErrorPost[]>(analysisErrorPostsUrl, {
    params: { date: formatDate(date, 'yyyy-MM-dd', 'en-US') },
  });
}
