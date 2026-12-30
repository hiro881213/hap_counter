import { HttpClient } from '@angular/common/http';
import { catchError, map, of, type Observable } from 'rxjs';
import { bbsPostUrl, type BbsVisit } from './store-record';

/** 投稿の来店情報を保存し、成功したかどうかを返す。一括保存で1件失敗しても残りを続けられるよう、失敗をエラーにしない。 */
export function saveBbsVisit(http: HttpClient, storeId: string, postId: string, visit: BbsVisit): Observable<boolean> {
  return http.put<void>(`${bbsPostUrl(storeId, postId)}/visits`, visit).pipe(
    map(() => true),
    catchError(() => of(false)),
  );
}
