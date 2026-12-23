import type { AnalysisErrorPost } from '../analysis-error-posts/analysis-error-post';
import type { HappingBar } from '../store-list/store-record';
import { type StoreVisitSummary, weekday } from '../store-visitor-summary/store-visit-summary';
import { visitTotal } from '../store-visitor-summary/visit-totals';
import { type LocationInfo, locationLevel } from '../../shared/location-catalog';

/** 全店舗を合わせた日付ごとの来店人数と、その合計。集計がない日は0人とする。棒の高さは最も多い日を1とする。 */
export function visitOverview(dates: readonly string[], summaries: readonly StoreVisitSummary[]) {
  const totals = dates.map(date =>
    summaries.filter(({ visitDate }) => visitDate === date).reduce((sum, summary) => sum + visitTotal(summary), 0),
  );
  const busiest = Math.max(...totals);
  return {
    total: totals.reduce((sum, total) => sum + total, 0),
    days: dates.map((date, index) => ({
      date,
      weekday: weekday(date),
      total: totals[index],
      height: busiest ? totals[index] / busiest : 0,
    })),
  };
}

/** 登録済みの店舗数。解析の失敗は、BBS解析が有効な店舗だけを数える。 */
export function storeOverview(stores: readonly HappingBar[]) {
  const enabled = stores.filter(store => store.bbsAnalysisEnabled);
  const failed = enabled.filter(store => store.bbsAnalyticsStatus === 'ERROR').length;
  return {
    count: stores.length,
    note: failed ? `BBS解析に失敗 ${failed}店舗` : `BBS解析が有効 ${enabled.length}店舗`,
    alert: failed > 0,
  };
}

export function errorPostOverview(posts: readonly AnalysisErrorPost[]) {
  return { count: posts.length, note: '今日の投稿', alert: posts.length > 0 };
}

export function locationOverview(locations: readonly LocationInfo[]) {
  const districts = locations.filter(location => locationLevel(location) === 'district').length;
  return { count: districts, note: '登録済みの地区', alert: false };
}
