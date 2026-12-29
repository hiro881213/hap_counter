import type { CheerioAPI } from 'cheerio/slim';
import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate, dayMs } from '../shared/business-date.ts';
import { childPageUrl, loadBbsHtml, paragraphsText } from './html-page.ts';
import { eligibleAuthor, isInRange, japanTime, parseAuthorSymbol, parseInternalNo } from './post-fields.ts';

/** 店舗がコメントへの返信とお知らせに使う投稿者名。 */
const staffName = 'miyako';
/** 投稿者名が未入力のコメントに使う名前。 */
const anonymousName = '名無し';
/** 非公開のコメントの本文。来店予告の内容は読めない。 */
const privateComment = 'このコメントは管理人のみ閲覧できます';

/** 「22日〜30日 来店予告」のような期間ごとのスレッド（ブログの記事）。 */
interface Thread {
  no: string;
  /** 来店予告を受け付ける期間（YYYY-MM-DD）。スレッドの投稿日から始まり、期間が読めない場合の終わりは null になる。 */
  from: string;
  to: string | null;
}

/**
 * 取得日付、省略した場合は今日と前日（5:00区切り）に該当するスレッドを開き、コメントのあるページを返す。
 * スレッドが1つだけの場合は、期間にかかわらずそのスレッドを開く。
 */
export async function fetchMiyako(
  url: URL,
  access: AccessBbs,
  { targetDate }: AnalysisRange,
  now = new Date(),
): Promise<string[]> {
  const threads = readThreads(loadBbsHtml(await access(url.href)));
  if (!threads.length) throw new Error('掲示板のスレッドが取得できません。');

  const dates = targetDate ? [targetDate] : [businessDate(now), businessDate(new Date(now.getTime() - dayMs))];
  const isOpen = ({ from, to }: Thread) => dates.some(date => from <= date && (!to || date <= to));
  const pages: string[] = [];
  for (const { no } of threads.length === 1 ? threads : threads.filter(isOpen)) {
    // コメントは全件がスレッドのページに表示される。
    pages.push(await access(childPageUrl(url, `blog-entry-${no}.html`)));
  }
  return pages;
}

function readThreads($: CheerioAPI): Thread[] {
  return $('#main_contents .entry')
    .toArray()
    .map(element => {
      const entry = $(element);
      const no = parseInternalNo(entry.attr('id')?.match(/^e(\d+)$/)?.[1]);
      const match = entry
        .find('.entry_date')
        .first()
        .text()
        .match(/(\d{4})\/(\d{2})\/(\d{2})\s+(\d{2}):(\d{2})/);
      const postedAt = match && japanTime(match[1], match[2], match[3], match[4], match[5]);
      if (!postedAt) throw new Error('掲示板のスレッドの投稿日時が取得できません。');
      const postedDate = businessDate(postedAt);
      const period = parsePeriod(entry.find('.entry_header').first().text(), postedDate);
      // 期間が始まる前から来店予告が書き込まれるため、投稿日から受け付けているとみなす。
      return { no, from: period && period.start < postedDate ? period.start : postedDate, to: period?.end ?? null };
    });
}

const datePattern = String.raw`(?:(\d{1,2})[月/])?(\d{1,2})日?(?:\([^)]*\))?`;
const periodPattern = new RegExp(String.raw`(?<![\d/])${datePattern}\s*[~〜-]\s*${datePattern}(?!\d)`);
const singleDatePattern = /(?<![\d/])(?:(\d{1,2})月)?(\d{1,2})日(?!\d)/;

/**
 * 「22日〜30日」「12/31〜1/5」のようなタイトルから期間を返す。日付が1つだけの場合は、その日だけの期間とする。
 * 年や月が省略されているため、始まりは投稿日に最も近い日付、終わりは始まり以降で最も近い日付とする。
 */
export function parsePeriod(title: string, postedDate: string): { start: string; end: string } | null {
  const text = title.normalize('NFKC');
  const period = text.match(periodPattern);
  const [, startMonth, startDay, endMonth, endDay] = period ?? text.match(singleDatePattern) ?? [];
  if (!startDay) return null;
  const start = findDate(postedDate, startMonth, startDay, [1, -1]);
  const end = start && (endDay ? findDate(start, endMonth, endDay, [1]) : start);
  return start && end ? { start, end } : null;
}

/** 基準日から近い順に directions の向き（1 は後、-1 は前）へ探し、月日が一致する日付を返す。月は省略できる。 */
function findDate(
  base: string,
  month: string | undefined,
  day: string,
  directions: readonly number[],
): string | undefined {
  for (let days = 0; days <= 366; days++) {
    for (const direction of directions) {
      const date = new Date(Date.parse(base) + direction * days * dayMs);
      if (date.getUTCDate() === Number(day) && (!month || date.getUTCMonth() + 1 === Number(month))) {
        return date.toISOString().slice(0, 10);
      }
    }
  }
  return undefined;
}

/**
 * スレッドへのコメントを表示順に返す。取得日付や登録済みの投稿Noを指定した場合は、その範囲のコメントだけを返す。
 * 店舗のコメントと非公開のコメントは、除外投稿者名の設定にかかわらず対象外とする。
 */
export function parseMiyako(html: string, excludedAuthors: readonly string[], range: AnalysisRange = {}): BbsPost[] {
  const $ = loadBbsHtml(html);
  const comments = $('#cm');
  if (!comments.length) throw new Error('掲示板のコメント欄が取得できません。');
  const posts: BbsPost[] = [];
  for (const element of comments.children('.sub_content')) {
    const comment = $(element);
    // 投稿日時、投稿者名、編集のリンクの順に並ぶ。
    const footer = comment.children('.sub_footer').children('li');
    // 投稿者名の後に、投稿者のサイトへのリンクの「URL」が必ず付く。
    const name = footer
      .eq(1)
      .text()
      .trim()
      .replace(/\s*URL$/, '');
    const authorName = eligibleAuthor(name || anonymousName, excludedAuthors);
    if (!authorName || authorName === staffName) continue;

    const internalNo = parseInternalNo(comment.attr('id')?.match(/^comment(\d+)$/)?.[1]);
    const match = footer
      .eq(0)
      .text()
      .match(/(\d{4})\/(\d{2})\/(\d{2})\((\d{2}):(\d{2})\)/);
    const postedAt = match && japanTime(match[1], match[2], match[3], match[4], match[5]);
    if (!isInRange({ internalNo, postedAt }, range)) continue;

    const body = comment.children('.sub_body');
    if (!body.length) throw new Error('掲示板の本文が取得できません。');
    const content = paragraphsText($, body);
    if (content === privateComment) continue;
    const title = comment.children('.sub_title').text().trim();
    posts.push({
      internalNo,
      postedAt,
      authorName,
      authorType: parseAuthorSymbol(authorName),
      // 未入力のタイトルは、空か「No title」になる。
      title: title === 'No title' ? '' : title,
      content,
    });
  }
  return posts;
}
