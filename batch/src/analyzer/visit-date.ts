import type { BbsPost } from '../model/bbs-post.ts';
import { businessDate, dayMs } from '../shared/business-date.ts';

type PostText = Pick<BbsPost, 'title' | 'content'>;

/** 来店日と、来店日を読み取った「明日」を除いたタイトル・本文。来店日を1つに決められない場合は null になる。 */
export type VisitDateResult = { visitDate: string; text: PostText } | null;

const weekdays = '日月火水木金土';
// 「月昼」「金夜」のような曜日の略記。「本日夜」「28日夜」「今月昼」などの一部は、曜日として読まない。
const weekdayTime = /(?<![\p{Script=Han}\d])([月火水木金土日])(朝|昼|夕|夜|晩|深夜)(?![がを])/gu;
const tomorrow = /明日|あした|明晩/g;
const today = /今日|本日|今夜|今晩|今から|これから|このあと|この後/;
// 「明日は仕事なので早めに行きます」のように、来店日ではない「明日」は読まない。
const visitTomorrow = new RegExp(
  String.raw`(?:${tomorrow.source})(?:(?!ので|[だるいす]から|ため|けど|けれど|仕事(?![終帰上])|休み|早い|早起|早番|[。!?\n]).){0,25}?(?:[行い]き|[行い]く|[行い]こう|伺[いうわ]|うかが[いうわ]|参加|向か|邪魔|じゃま|寄り|寄る|来店|遊び)`,
);
// タイトルが「明日」「明日昼から」のように短い場合は、本文に来店日がなくても来店日とみなす。
const tomorrowTitle = new RegExp(`^(?:${tomorrow.source})[^。!?]{0,6}$`);
/** 昼の部が終わったとみなす時刻（日本時間）。 */
const daytimeEndHour = 18;

const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10);

/** 営業日（日本時間の5:00区切り）の中での時刻。翌日の4時台は 28 になる。 */
const businessHour = (time: Date) => ((time.getTime() / (60 * 60 * 1000) + 4) % 24) + 5;

/**
 * 投稿の「明日」と曜日の略記から来店日を決める。記載がなければ、イベントの来店日か投稿日とする。
 * 日付は投稿日時の営業日から数えるため、0:00〜4:59 の投稿の「明日」は、その日の5:00からの営業日になる。
 * 記載どうしや、イベントの来店日と食い違う場合は、誤った日に数えないよう null を返す。
 */
export function readVisitDate(
  { title, content }: PostText,
  { postedAt, createdAt, eventDate }: { postedAt: Date | null; createdAt: Date; eventDate: string | null },
): VisitDateResult {
  const text = `${title}\n${content}`.normalize('NFKC');
  const postedDate = businessDate(postedAt ?? createdAt);
  const mentionsTomorrow = text.search(tomorrow) >= 0;
  const weekdayTimes = Array.from(text.matchAll(weekdayTime), ([, weekday, time]) => ({ weekday, time }));
  if (!mentionsTomorrow && !weekdayTimes.length) {
    return { visitDate: eventDate ?? postedDate, text: { title, content } };
  }
  // 投稿日時が不明な場合は、いつから見た日付か分からない。
  if (!postedAt) return null;

  const dates = new Set<string>();
  if (eventDate) dates.add(eventDate);
  if (mentionsTomorrow) {
    if (!visitTomorrow.test(text) && !tomorrowTitle.test(title.normalize('NFKC').trim())) return null;
    dates.add(addDays(postedDate, 1));
  }
  for (const { weekday, time } of weekdayTimes) {
    const days = (weekdays.indexOf(weekday) - new Date(postedDate).getUTCDay() + 7) % 7;
    // 昼が過ぎてからの当日の「昼」は、来店の報告か次の週か判断できない。
    if (!days && /朝|昼/.test(time) && businessHour(postedAt) >= daytimeEndHour) return null;
    dates.add(addDays(postedDate, days));
  }
  if (today.test(text)) dates.add(postedDate);
  if (dates.size !== 1) return null;

  // 来店日が決まった「明日」は、人数を数えるときに別の日の来店とみなさないよう除く。
  const withoutTomorrow = (value: string) => value.normalize('NFKC').replaceAll(tomorrow, '');
  return {
    visitDate: [...dates][0],
    text: mentionsTomorrow ? { title: withoutTomorrow(title), content: withoutTomorrow(content) } : { title, content },
  };
}
