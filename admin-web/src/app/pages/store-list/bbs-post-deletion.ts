import { HttpClient, type HttpErrorResponse } from '@angular/common/http';
import type { MatDialog } from '@angular/material/dialog';
import { catchError, filter, map, of, type Observable } from 'rxjs';
import { confirmDelete } from '../../shared/dialogs/delete-confirmation-dialog';
import { bbsPostUrl } from './store-record';

/**
 * 投稿を削除し、成功したかどうかを返す。一括保存で1件失敗しても残りを続けられるよう、失敗をエラーにしない。
 * やり直したときに削除済みの投稿で失敗しないよう、404は削除できたものとして扱う。
 */
export function deleteBbsPost(http: HttpClient, storeId: string, postId: string): Observable<boolean> {
  return http.delete<void>(bbsPostUrl(storeId, postId)).pipe(
    map(() => true),
    catchError((error: HttpErrorResponse) => of(error.status === 404)),
  );
}

/**
 * 一括保存を始めてよいときだけ値を流す。削除する投稿があるときは、削除する件数と、あわせて来店情報を登録する件数を確認する。
 */
export function confirmBulkSave(dialog: MatDialog, deletions: number, registrations: number): Observable<unknown> {
  if (!deletions) return of(true);
  return confirmDelete(dialog, {
    title: '投稿を一括削除',
    name: `削除設定した${deletions}件の投稿`,
    description: [
      '投稿に紐づく来店情報も削除されます。掲示板の元の投稿は残ります。',
      registrations ? `編集中の${registrations}件の投稿は、来店情報を登録します。` : '',
    ].join(''),
  }).pipe(filter(confirmed => !!confirmed));
}
