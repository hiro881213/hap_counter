const hourMs = 60 * 60 * 1000;
export const dayMs = 24 * hourMs;

// 日本時間の5:00に日付が切り替わるため、UTC+9 から5時間を引いた日付を使う。
export function businessDate(time: Date): string {
  return new Date(time.getTime() + 4 * hourMs).toISOString().slice(0, 10);
}

/** 日付（YYYY-MM-DD）から days 日後（負の数なら前）の日付を返す。 */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10);
}

/** 日付（YYYY-MM-DD）の始まりと、次の日付の始まりを返す。 */
export function businessDateRange(date: string): { start: Date; end: Date } {
  const start = Date.parse(date) - 4 * hourMs;
  return { start: new Date(start), end: new Date(start + dayMs) };
}

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(value);
}

/** 年・月・日を順に取り出した正規表現の結果から、日付（YYYY-MM-DD）を返す。一致しない場合や、存在しない日付は null にする。 */
export function matchedDate(match: RegExpMatchArray | null): string | null {
  if (!match) return null;
  const [, year, month, day] = match;
  const date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  return isCalendarDate(date) ? date : null;
}
