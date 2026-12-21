import { formatDate } from '@angular/common';

/** 投稿日付は日本時間の5:00に切り替わる。現在の投稿日付をその日の0:00として返す。 */
export function currentPostDate(): Date {
  const date = formatDate(Date.now() - 5 * 60 * 60 * 1000, 'yyyy-MM-dd', 'en-US', '+0900');
  return new Date(date + 'T00:00:00');
}
