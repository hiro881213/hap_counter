import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate, dayMs } from '../shared/business-date.ts';
import { isInRange, parseInternalNo, parseVisitPost, parseVisitTime } from './post-fields.ts';

// 掲示板のHTMLには投稿が含まれないため、ページ内のスクリプトと同じ API（getPosts）から、掲示板の営業日ごとの全投稿を取得する。
// 掲示板の営業日は日本時間の4:00に切り替わり、5:00区切りの取得日付とずれるため、取得日付とその翌日の営業日を読む。
const latestDateKey = 'today';
/** 掲示板の営業日の切り替え時刻がこれより遅いと、取得日付の翌日の営業日まででは5:00前の投稿を取りこぼす。 */
const latestResetTime = '05:00';

/** 掲示板URLと同じサイトの、営業日（YYYY-MM-DD または today）の投稿を返す API の URL を返す。 */
export function evePostsUrl(url: URL, dateKey: string): string {
  const api = new URL('/.netlify/functions/getPosts', url);
  api.searchParams.set('dateKey', dateKey);
  return api.href;
}

/**
 * 取得日付を指定した場合はその日の投稿を含む営業日、登録済みの最大の投稿Noを指定した場合はその投稿の日から今日までの営業日、
 * どちらもない場合は今日の営業日の投稿を返す。今日より後の営業日を指定すると今日の投稿が返るため、今日までにとどめる。
 */
export async function fetchEve(url: URL, access: AccessBbs, { targetDate, latestSavedNo }: AnalysisRange) {
  const latest = await access(evePostsUrl(url, latestDateKey));
  const { currentBusinessDate: today, settings } = readResponse(latest);
  const resetTime = settings?.businessResetTime;
  if (typeof resetTime === 'string' && resetTime > latestResetTime) {
    throw new Error(`掲示板の営業日の切り替え時刻（${resetTime}）に対応していません。`);
  }

  let first: string;
  let last: string;
  if (targetDate) {
    first = targetDate;
    last = nextDate(targetDate);
  } else if (latestSavedNo) {
    // 投稿Noは投稿日時のミリ秒。5:00区切りの日付は、4:00に切り替わる掲示板の営業日と同じか前日になる。
    first = businessDate(new Date(Number(latestSavedNo)));
    last = today;
  } else {
    return [latest];
  }

  const pages: string[] = [];
  for (let date = first; date <= last && date <= today; date = nextDate(date)) {
    pages.push(date === today ? latest : await access(evePostsUrl(url, date)));
  }
  return pages;
}

const nextDate = (date: string) => new Date(Date.parse(date) + dayMs).toISOString().slice(0, 10);

interface EveResponse {
  currentBusinessDate: string;
  settings?: Record<string, unknown>;
  posts: Record<string, unknown>[];
}

function readResponse(json: string): EveResponse {
  const response = JSON.parse(json) ?? {};
  if (!Array.isArray(response.posts) || typeof response.currentBusinessDate !== 'string') {
    throw new Error('掲示板の投稿データの形式が不正です。');
  }
  return response;
}

/**
 * 投稿の id ごとの投稿Noを返す。投稿Noは投稿日時のミリ秒とし、同じ時刻の投稿は id の昇順に1ずつずらす。
 * 投稿日時の多くは秒単位で同じ秒の投稿もあるため、ずらさないと1件にまとまってしまう。
 * 番号が変わらないよう、管理人の投稿や除外投稿者の投稿も含めた全投稿で振る。
 */
export function eveInternalNos(posts: readonly Record<string, unknown>[]): Map<string, string> {
  const timed = posts.map(({ id, createdAt }) => {
    if (typeof id !== 'string' || !id) throw new Error('掲示板の投稿IDが取得できません。');
    return { id, no: BigInt(parseVisitTime(createdAt).internalNo) };
  });
  timed.sort((a, b) => (a.no === b.no ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.no < b.no ? -1 : 1));
  const nos = new Map<string, string>();
  let previous = -1n;
  for (const { id, no } of timed) {
    // 前の投稿と同じ番号（ずらした結果を含む）になる場合は、その次の番号にする。
    previous = no > previous ? no : previous + 1n;
    nos.set(id, parseInternalNo(String(previous)));
  }
  return nos;
}

/**
 * 営業日の投稿を、取得日付または登録済みの最大の投稿Noで絞り込む。
 * 管理人の投稿（店舗のお知らせ）と、投稿に付く管理人の返信は、除外投稿者名の設定にかかわらず対象外とする。
 */
export function parseEve(json: string, excludedAuthors: readonly string[], range: AnalysisRange = {}): BbsPost[] {
  const { posts } = readResponse(json);
  const internalNos = eveInternalNos(posts);
  return posts.flatMap(raw => {
    if (raw.isAdmin === true) return [];
    const post = parseVisitPost(
      { name: raw.nickname, gender: raw.gender, comment: raw.comment, timestamp: raw.createdAt },
      excludedAuthors,
    );
    if (!post) return [];
    const eve = { ...post, internalNo: internalNos.get(String(raw.id)) ?? post.internalNo };
    return isInRange(eve, range) ? [eve] : [];
  });
}
