import { HttpClient } from '@angular/common/http';
import { catchError, map, of, type Observable } from 'rxjs';

const timeout = 35_000;

export type BbsAnalysisRange = { untilSavedPost: true } | { targetDate: string };

export type BbsAnalysisRequest = BbsAnalysisRange & { storeId: string | null; skipRecentSuccess: boolean };

/** 店舗のBBSを解析する。直近に成功していてスキップされた場合は null を返す。 */
export function analyzeBbs(http: HttpClient, request: BbsAnalysisRequest): Observable<{ html: string } | null> {
  return http.post<{ html: string } | null>('/batch-api/analyze-bbs', request, { timeout });
}

/** 店舗を区別せず、未解析の全投稿の人数を数える。 */
export function analyzeVisitors(http: HttpClient): Observable<'done' | 'failed'> {
  return http.post<void>('/batch-api/analyze-visitors', {}, { timeout }).pipe(
    map(() => 'done' as const),
    catchError(() => of('failed' as const)),
  );
}
