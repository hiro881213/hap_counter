import type { CheerioAPI } from 'cheerio/slim';
import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost, ReplyBbs } from '../model/bbs-post.ts';
import { dayMs, isCalendarDate } from '../shared/business-date.ts';
import { loadBbsHtml, paragraphsText } from './html-page.ts';
import { fetchPagesInRange, summarizePosts, type PagedBbs, type PageSummary } from './paging.ts';
import { eligibleAuthor, isInRange, isNewerNo, japanTime, parseInternalNo } from './post-fields.ts';

const threadsPerPage = 10;
/** ページ送りには最新の20ページしか表示されないため、実際のページ数（2026年12月で RUSK は500以上、HONEY_TRAP は700以上、FACE は80以上、SPEAR は40以上）より大きい値にする。 */
const lastPage = 2_000;

interface ThreadBbsOptions {
  /** 1日に増えるおおよそのページ数。取得日付のページを探し始める位置の見当に使う。 */
  pagesPerDay: number;
  /** 店舗の投稿者名。省略時は、除外投稿者名の設定をすべて店舗の投稿者名とみなす。 */
  staffNames?: readonly string[];
}

interface AuthorNames {
  /** 店舗の投稿者名。この投稿者のスレッドをイベントとして扱う。 */
  staff: readonly string[];
  /** 店舗も含めた、投稿を保存しない投稿者名。 */
  excluded: readonly string[];
}

/** RUSK・HONEY_TRAP・FACE・SPEAR など同じ仕組みの返信投稿型の掲示板（`dl.block_all`、1ページ10件）の取得と解析を作る。 */
export function createThreadBbs({ pagesPerDay, staffNames }: ThreadBbsOptions) {
  const authorNames = (excludedAuthors: readonly string[]): AuthorNames => ({
    staff: staffNames ?? excludedAuthors,
    excluded: [...(staffNames ?? []), ...excludedAuthors],
  });
  return {
    /** 解析する範囲の投稿か返信があるページを返す。 */
    fetch: (url: URL, access: AccessBbs, range: AnalysisRange, excludedAuthors: readonly string[]) =>
      fetchThreadPages(url, access, range, authorNames(excludedAuthors).staff, pagesPerDay),
    parse: (html: string, excludedAuthors: readonly string[], range?: AnalysisRange) =>
      parseThreads(html, authorNames(excludedAuthors), range),
  };
}

/** 1 を最新とするページ番号から、そのページのURL（`index.php?page=<表示を始める位置>`）を返す。 */
export function threadPageUrl(url: URL, page: number): string {
  // 最新のページは、登録された掲示板URLをそのまま取得する。
  if (page === 1) return url.href;
  const pageUrl = new URL('index.php', url);
  pageUrl.searchParams.set('page', String((page - 1) * threadsPerPage));
  return pageUrl.href;
}

async function fetchThreadPages(
  url: URL,
  access: AccessBbs,
  range: AnalysisRange,
  staffNames: readonly string[],
  pagesPerDay: number,
): Promise<string[]> {
  const bbs: PagedBbs = {
    firstPage: 1,
    fetchPage: page => access(threadPageUrl(url, page)),
    summarize: html => pageInfo(html, staffNames),
  };
  const pages = await fetchPagesInRange(bbs, range, pagesPerDay);
  if (!range.targetDate) return pages;
  // pageInfo は翌日の返信のページも対象日に含めるため、その日の投稿か返信があるページだけを残す。
  return pages.filter(html =>
    readThreads(loadBbsHtml(html)).some(({ post, replies }) =>
      [post, ...replies].some(({ info }) => isInRange(info, range)),
    ),
  );
}

type Element = ReturnType<CheerioAPI>;
type PostInfo = Pick<BbsPost, 'internalNo' | 'postedAt'>;

interface PostElement {
  title: string;
  /** 投稿者名・本文・投稿日時を含む要素。 */
  body: Element;
  info: PostInfo;
}

/** スレッドを、最後に返信があった順（表示順）に返す。開催の近いイベントのスレッドは先頭に固定される。 */
function readThreads($: CheerioAPI): Array<{ post: PostElement; replies: PostElement[] }> {
  // 見出し（dt）の次の dd に、投稿（dl.contributor）と返信の一覧（dl.return）が並ぶ。返信の中も同じ形になっている。
  const read = (heading: Element): PostElement => {
    const body = heading.next('dd').children('dl.contributor');
    return { title: heading.text().trim(), body, info: readInfo(body) };
  };
  return $('dl.block_all > dt.title')
    .toArray()
    .map(element => ({
      post: read($(element)),
      replies: $(element)
        .next('dd')
        .children('dl.return')
        .children('dt.title')
        .toArray()
        .map(reply => read($(reply))),
    }));
}

/** 「記事番号：66411」から投稿No、「2026/12/27(Sun) 11:48:29」から日本時間の投稿日時を読む。 */
function readInfo(body: Element): PostInfo {
  const internalNo = parseInternalNo(body.find('.time_block .number').first().text().trim());
  const match = body
    .find('.time_block .date')
    .first()
    .text()
    .match(/(\d{4})\/(\d{2})\/(\d{2})\([^)]*\) (\d{2}):(\d{2}):(\d{2})(?!\d)/);
  return { internalNo, postedAt: match && japanTime(match[1], match[2], match[3], match[4], match[5], match[6]) };
}

/** 投稿者名を返す。指定した名前を含む投稿者の場合は undefined を返す。 */
const readAuthor = ({ body }: PostElement, excludedNames: readonly string[]) =>
  eligibleAuthor(body.find('.name_block .name').first().text().trim(), excludedNames);

const newerInfo = (left: PostInfo, right: PostInfo) => (isNewerNo(right.internalNo, left.internalNo) ? right : left);

/**
 * スレッドは最後に返信があった順に並ぶため、ページの番号と日付には、各スレッドの最後の投稿か返信を使う。
 * 店舗のイベントのスレッドは先頭に固定され、登録済みの番号があっても次のページに新しい投稿があるため、番号に含めない。
 * 通常の投稿も、古い番号のまま新しいスレッドの間に表示されることがあるため、ページ内で最大の番号だけを返し、
 * すべての通常の投稿が登録済みの番号以下になるまで次のページに進むようにする。
 * 閉店後の投稿には翌日の営業日に返信が付くため、最後の返信の前日も、そのページに投稿がある可能性のある日付に含める。
 */
function pageInfo(html: string, staffNames: readonly string[]): PageSummary {
  const latest = readThreads(loadBbsHtml(html)).map(({ post, replies }) => ({
    isStaff: !readAuthor(post, staffNames),
    info: replies.map(reply => reply.info).reduce(newerInfo, post.info),
  }));
  const infos = latest.map(({ info }) => info);
  const dayBefore = infos.map(({ internalNo, postedAt }) => ({
    internalNo,
    postedAt: postedAt && new Date(postedAt.getTime() - dayMs),
  }));
  const visitors = latest.filter(({ isStaff }) => !isStaff).map(({ info }) => info);
  return {
    ...summarizePosts([...infos, ...dayBefore], lastPage),
    internalNos: visitors.length ? [visitors.reduce(newerInfo).internalNo] : [],
  };
}

/**
 * ページ内の通常の投稿と、店舗のイベントのスレッドへの返信を表示順に返す。
 * 取得日付を指定した場合は、その日の投稿と返信だけを返す。固定されたスレッドの返信や、古い番号のまま表示される投稿を
 * 取りこぼさないよう、登録済みの投稿Noでは絞り込まない（登録済みの投稿は保存時に除く）。
 * 通常の投稿への返信は、店舗のお礼か投稿者本人の補足のため、二重に数えないよう対象外とする。
 */
function parseThreads(html: string, { staff, excluded }: AuthorNames, { targetDate }: AnalysisRange = {}): ReplyBbs {
  const $ = loadBbsHtml(html);
  const result: ReplyBbs = { events: [], posts: [] };
  const addPost = (post: PostElement, eventNo: string | null) => {
    const authorName = readAuthor(post, excluded);
    if (!authorName || !isInRange(post.info, { targetDate })) return;
    const text = post.body.find('.text').first();
    if (!text.length) throw new Error('掲示板の本文が取得できません。');
    result.posts.push({
      ...post.info,
      authorName,
      authorType: parseSex(post.body.find('.name_block .sex').first().text()),
      title: post.title,
      content: paragraphsText($, text),
      eventNo,
    });
  };

  for (const { post, replies } of readThreads($)) {
    if (readAuthor(post, staff)) {
      addPost(post, null);
      continue;
    }
    const { internalNo, postedAt } = post.info;
    const visitDate = parseEventDate(post.title, postedAt);
    const count = result.posts.length;
    for (const reply of replies) addPost(reply, visitDate && internalNo);
    const hasReplies = result.posts.length > count;
    if (visitDate && (hasReplies || isInRange(post.info, { targetDate })))
      result.events.push({ internalNo, visitDate });
  }
  return result;
}

/** 「(女性)」の形式。未選択の場合は空になる。 */
function parseSex(text: string): BbsPost['authorType'] {
  switch (text.trim()) {
    case '(男性)':
      return 'MAN';
    case '(女性)':
      return 'WOMAN';
    case '(カップル)':
      return 'CAPPLE';
    default:
      return 'OTHER';
  }
}

/**
 * 「12月28日(月)BAR RUSKの営業◆…」のようなイベントのタイトルから、最初に書かれた日付を開始日（YYYY-MM-DD）として返す。
 * タイトルに年がないため、投稿日時に最も近い年とする。日付が読めない場合は null を返す。
 */
export function parseEventDate(title: string, postedAt: Date | null): string | null {
  if (!postedAt) return null;
  const match = title.normalize('NFKC').match(/(?<!\d)(\d{1,2})\s*[月/]\s*(\d{1,2})(?!\d)/);
  if (!match) return null;
  const monthDay = `${match[1].padStart(2, '0')}-${match[2].padStart(2, '0')}`;
  const distance = (date: string) => Math.abs(Date.parse(date) - postedAt.getTime());
  const year = postedAt.getUTCFullYear();
  const [nearest] = [year - 1, year, year + 1]
    .map(value => `${value}-${monthDay}`)
    .filter(isCalendarDate)
    .sort((left, right) => distance(left) - distance(right));
  return nearest ?? null;
}
