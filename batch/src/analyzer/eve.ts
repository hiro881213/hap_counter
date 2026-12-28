import * as v from 'valibot';
import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate, dayMs } from '../shared/business-date.ts';
import { parseShape } from '../shared/parse-shape.ts';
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
  if (resetTime && resetTime > latestResetTime) {
    throw new Error(`掲示板の営業日の切り替え時刻（${resetTime}）に対応していません。`);
  }

  let first: string;
  let last: string;
  if (targetDate) {
    first = targetDate;
    last = nextDate(targetDate);
  } else if (latestSavedNo) {
    // 投稿Noは投稿日時のミリ秒（同じ時刻の投稿は数ミリ秒ずらす）。5:00区切りの日付は、4:00に切り替わる掲示板の営業日と同じか前日になる。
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

const responseSchema = v.object({
  currentBusinessDate: v.string(),
  // 切り替え時刻が読めない場合は、既定の時刻とみなして解析を続ける。
  settings: v.fallback(v.nullable(v.object({ businessResetTime: v.string() })), null),
  posts: v.array(v.record(v.string(), v.unknown())),
});

const readResponse = (json: string) =>
  parseShape(responseSchema, JSON.parse(json), '掲示板の投稿データの形式が不正です。');

const postIdError = '掲示板の投稿IDが取得できません。';
const postIdSchema = v.pipe(v.string(postIdError), v.nonEmpty(postIdError));

/**
 * 投稿と同じ並びで投稿Noを返す。投稿Noは投稿日時のミリ秒とし、前の投稿No以下になる投稿（同じ時刻の投稿など）は、
 * id の昇順に前の投稿No+1にずらす。投稿日時の多くは秒単位で同じ秒の投稿もあるため、ずらさないと1件にまとまってしまう。
 * 番号が変わらないよう、管理人の投稿や転載、除外投稿者の投稿も含めた全投稿で振る。
 */
export function eveInternalNos(posts: readonly Record<string, unknown>[]): string[] {
  const timed = posts.map(({ id, createdAt }, index) => ({
    index,
    id: v.parse(postIdSchema, id),
    time: BigInt(parseVisitTime(createdAt).internalNo),
  }));
  timed.sort((a, b) => (a.time !== b.time ? (a.time < b.time ? -1 : 1) : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const nos: string[] = [];
  let previous = -1n;
  for (const { index, time } of timed) {
    previous = time > previous ? time : previous + 1n;
    nos[index] = parseInternalNo(String(previous));
  }
  return nos;
}

/**
 * EVE の掲示板には ROMANTIC の掲示板の投稿が自動で転載され（source は「Romantic BBS」）、両店で二重に数えてしまう。
 * EVE に直接書かれた投稿の source は「local」のため、それ以外の値の投稿を転載とみなす。source がない投稿は、取りこぼさないよう転載とみなさない。
 */
const isReposted = (source: unknown) => typeof source === 'string' && source !== 'local';

/**
 * 営業日の投稿を、取得日付または登録済みの最大の投稿Noで絞り込む。
 * 管理人の投稿（店舗のお知らせ）と投稿に付く管理人の返信、ほかの掲示板からの転載は、除外投稿者名の設定にかかわらず対象外とする。
 */
export function parseEve(json: string, excludedAuthors: readonly string[], range: AnalysisRange = {}): BbsPost[] {
  const { posts } = readResponse(json);
  const internalNos = eveInternalNos(posts);
  return posts.flatMap((raw, index) => {
    if (raw.isAdmin === true || isReposted(raw.source)) return [];
    const post = parseVisitPost(
      { name: raw.nickname, gender: raw.gender, comment: raw.comment, timestamp: raw.createdAt },
      excludedAuthors,
    );
    if (!post) return [];
    const eve = { ...post, internalNo: internalNos[index] };
    return isInRange(eve, range) ? [eve] : [];
  });
}
