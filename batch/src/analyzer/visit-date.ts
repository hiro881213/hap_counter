import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate, dayMs } from '../shared/business-date.ts';

type PostText = Pick<BbsPost, 'title' | 'content'>;

/** 来店日と、来店日を読み取った「明日」や日付を除いたタイトル・本文。来店日を1つに決められない場合は null になる。 */
export type VisitDateResult = { visitDate: string; text: PostText } | null;

const weekdays = '日月火水木金土';
// 「月昼」「金夜」のような曜日の略記。「本日夜」「28日夜」「今月昼」などの一部は、曜日として読まない。
const weekdayTime = /(?<![\p{Script=Han}\d])([月火水木金土日])(朝|昼|夕|夜|晩|深夜)(?![がを])/gu;
const tomorrow = /明日|あした|明晩/g;
const today = /今日|本日|今夜|今晩|今から|これから|このあと|この後/;
// 「30日」「1/9」「1月9日」。「10日ぶり」「2日ほど」のような日数や、年の付いた日付は読まない。
const monthDay = /(?<![\d/])(\d{1,2})(?:\/|月)(\d{1,2})日?(?![\d/])/g;
const dayOfMonth = /(?<![\d/月])(\d{1,2})日(?!間|目|ぶり|以上|以内|連続|前|後|ほど|くらい|ぐらい|ずつ)/g;
// 「先週の金曜」「毎週土曜」「第2土曜」は、どの日か決められないため読まない。
const weekdayName = /(?<![\d週]|週の)([日月火水木金土])曜日?/g;
// 「明日は仕事なので早めに行きます」のように、来店日ではない「明日」や日付は読まない。
const visitAfter =
  /^(?:の?(?:朝|昼|夕方|夜|深夜)(?:の部)?[。、\s]*)?(?:(?!ので|[だるいす]から|ため|けど|けれど|仕事(?![終帰上])|休み|早い[。!?\n]|早起|早番|[。!?\n]).){0,25}?(?:[行い]き|[行い]く|[行い]こう|[行い]けたら|[行い]け(?:そう|れば|ます|る)|[行い]かせて|[来き]ます|寄れ|伺|うかが[いうわえ]|参加|向か|邪魔|じゃま|寄り|寄る|来店|遊び)/;
// タイトルが「明日」「12/29昼」のように短い場合は、本文に来店日がなくても来店日とみなす。
const shortTitleRest = /^[^。!?\n]{0,8}(?:\n|$)/;
// 「明日の夜に♡」「明日仕事終わりに!」のように、来る時間だけを続けた短い文も来店日とみなす。
const visitTimeAfter = /^の?(?:朝|昼|夕方|夜|深夜|仕事(?:終わ|帰)り)(?:の部)?(?:から|に)?[^\p{L}\p{N}]*(?:\n|$)/u;
/** 日付から来店日とみなす日数。過ぎた日付の話題を、翌月や翌年の来店日と読まないようにする。 */
const maxDaysAhead = 14;
/** 昼の部が終わったとみなす時刻（日本時間）。 */
const daytimeEndHour = 18;

const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10);

/** 営業日（日本時間の5:00区切り）の中での時刻。翌日の4時台は 28 になる。 */
const businessHour = (time: Date) => ((time.getTime() / (60 * 60 * 1000) + 4) % 24) + 5;

/** 投稿日以降で最も近い、その月日（month が undefined なら日だけ）の日付を返す。離れすぎている場合は undefined とする。 */
function nearestDate(postedDate: string, month: number | undefined, day: number): string | undefined {
  for (let days = 0; days <= maxDaysAhead; days++) {
    const date = addDays(postedDate, days);
    const [, dateMonth, dateDay] = date.split('-').map(Number);
    if (dateDay === day && (month === undefined || dateMonth === month)) return date;
  }
  return undefined;
}

const daysUntilWeekday = (postedDate: string, weekday: string) =>
  (weekdays.indexOf(weekday) - new Date(postedDate).getUTCDay() + 7) % 7;

/** 本文の「明日」、日付、曜日と、それぞれが指す日付（決められない場合は undefined）を返す。 */
function readDateWords(text: string, postedDate: string) {
  const words = (pattern: RegExp, toDate: (match: RegExpMatchArray) => string | undefined) =>
    Array.from(text.matchAll(pattern), match => ({
      word: match[0],
      end: match.index + match[0].length,
      date: toDate(match),
    }));
  return [
    ...words(tomorrow, () => addDays(postedDate, 1)),
    ...words(monthDay, ([, month, day]) => nearestDate(postedDate, Number(month), Number(day))),
    ...words(dayOfMonth, ([, day]) => nearestDate(postedDate, undefined, Number(day))),
    ...words(weekdayName, ([, weekday]) => addDays(postedDate, daysUntilWeekday(postedDate, weekday))),
  ];
}

/**
 * 投稿の「明日」、日付、曜日から来店日を決める。記載がなければ、イベントの来店日か投稿日とする。
 * 日付は投稿日時の営業日から数えるため、0:00〜4:59 の投稿の「明日」は、その日の5:00からの営業日になる。
 * 記載どうしや、イベントの来店日と食い違う場合は、誤った日に数えないよう null を返す。
 */
export function readVisitDate(
  { title, content }: PostText,
  { postedAt, createdAt, eventDate }: { postedAt: Date | null; createdAt: Date; eventDate: string | null },
): VisitDateResult {
  const normalizedTitle = title.normalize('NFKC').trim();
  const text = `${normalizedTitle}\n${content.normalize('NFKC')}`;
  const postedDate = businessDate(postedAt ?? createdAt);
  const dateWords = readDateWords(text, postedDate);
  const weekdayTimes = Array.from(text.matchAll(weekdayTime), ([, weekday, time]) => ({ weekday, time }));
  if (!dateWords.length && !weekdayTimes.length) {
    return { visitDate: eventDate ?? postedDate, text: { title, content } };
  }
  // 投稿日時が不明な場合は、いつから見た日付か分からない。
  if (!postedAt) return null;

  // 同じ日付の記載のうち1つでも来店の記載につながっていれば、その日付を来店日とみなす。
  const visitDates = new Set<string | undefined>();
  for (const { word, end, date } of dateWords) {
    const rest = text.slice(end);
    const isTitle = end === word.length && end <= normalizedTitle.length;
    if (visitAfter.test(rest) || visitTimeAfter.test(rest) || (isTitle && shortTitleRest.test(rest)))
      visitDates.add(date);
  }
  if (dateWords.some(({ date }) => !date || !visitDates.has(date))) return null;

  const dates = new Set(dateWords.map(({ date }) => date!));
  if (eventDate) dates.add(eventDate);
  for (const { weekday, time } of weekdayTimes) {
    const days = daysUntilWeekday(postedDate, weekday);
    // 昼が過ぎてからの当日の「昼」は、来店の報告か次の週か判断できない。
    if (!days && /朝|昼/.test(time) && businessHour(postedAt) >= daytimeEndHour) return null;
    dates.add(addDays(postedDate, days));
  }
  // イベントのスレッドへの返信は、「今日」と書いてあってもイベントの来店日の予告とみなす。
  if (!eventDate && today.test(text)) dates.add(postedDate);
  if (dates.size !== 1) return null;

  // 来店日が決まった記載は、人数を数えるときに別の日の来店とみなさないよう除く。
  const withoutDates = (value: string) =>
    [tomorrow, monthDay, dayOfMonth, weekdayName].reduce(
      (rest, pattern) => rest.replaceAll(pattern, ''),
      value.normalize('NFKC'),
    );
  return {
    visitDate: [...dates][0],
    text: dateWords.length ? { title: withoutDates(title), content: withoutDates(content) } : { title, content },
  };
}
