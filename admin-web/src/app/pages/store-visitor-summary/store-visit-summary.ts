import { formatDate } from '@angular/common';
import type { HttpClient } from '@angular/common/http';
import type { components } from '../../../../../api-types/schema';
import { currentPostDate } from '../../shared/post-date';

export type StoreVisitSummary = Readonly<components['schemas']['StoreVisitSummaryInfo']>;

export const visitSummariesUrl = '/api/admin/visit-summaries';

const summaryDays = 7;

/** 集計する来店日（yyyy-MM-dd）。日本時間5:00に切り替わる現在の日付の、前日までの7日間を古い順に返す。 */
export function summaryDates(): readonly string[] {
  const today = currentPostDate();
  return Array.from({ length: summaryDays }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - summaryDays + index);
    return formatDate(date, 'yyyy-MM-dd', 'en-US');
  });
}

/** 来店日（yyyy-MM-dd）の曜日を1文字で返す。日付だけの文字列は UTC として読まれるため、UTC の曜日を使う。 */
export function weekday(date: string): string {
  return '日月火水木金土'[new Date(date).getUTCDay()];
}

/** 指定した店舗の来店人数を店舗と来店日ごとに合計し、来店者集計テーブルの同じ店舗・期間の集計を置き換える。 */
export function aggregateVisits(http: HttpClient, dates: readonly string[], storeIds: readonly string[]) {
  return http.post<void>(visitSummariesUrl, null, { params: { ...dateRange(dates), storeId: storeIds } });
}

/** 来店者集計テーブルに保存された全店舗の来店人数を取得する。集計がない店舗と日付は含まれない。 */
export function loadVisitSummaries(http: HttpClient, dates: readonly string[]) {
  return http.get<readonly StoreVisitSummary[]>(visitSummariesUrl, { params: dateRange(dates) });
}

/** 日本時間5:00に切り替わる今日の来店人数を、集計を待たずに全店舗分取得する。来店情報がない店舗は含まれない。 */
export function loadLiveVisits(http: HttpClient, date: Date) {
  return http.get<readonly StoreVisitSummary[]>(`${visitSummariesUrl}/live`, {
    params: { date: formatDate(date, 'yyyy-MM-dd', 'en-US') },
  });
}

function dateRange(dates: readonly string[]) {
  return { from: dates[0], to: dates[dates.length - 1] };
}
