export type BbsAnalyticsResultStatus = 'SUCCESS' | 'ERROR';

/** 解析する投稿の範囲。どちらも省略した場合は最新のページを対象とする。 */
export interface AnalysisRange {
  /** この日付（YYYY-MM-DD、5:00区切り）の投稿だけを対象とする。 */
  targetDate?: string;
  /** 登録済みの最大の投稿No。これより新しい投稿だけを対象とする。 */
  latestSavedNo?: string;
}

/** POST で送る内容。文字列は JSON、URLSearchParams はフォームとして送る。 */
export type RequestBody = string | URLSearchParams;

/** 掲示板から本文を取得する。body を指定した場合は、その内容を POST で送る。 */
export type AccessBbs = (url: string, body?: RequestBody) => Promise<string>;
