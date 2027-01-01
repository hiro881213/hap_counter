import type { CheerioAPI } from 'cheerio/slim';
import * as v from 'valibot';
import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';
import type { ReplyBbs } from '../model/bbs-post.ts';
import { addDays, businessDate, isCalendarDate } from '../shared/business-date.ts';
import { parseShape } from '../shared/parse-shape.ts';
import { loadBbsHtml, paragraphsText } from './html-page.ts';
import { anonymousName, eligibleAuthor, japanTime, parseGender, parseInternalNo } from './post-fields.ts';

/** イベントカレンダーで日付を選んだときに開く、イベントの詳細と掲示板のポップアップの番号。 */
const popupId = '334';
/** WordPress の API で1回に取得できる最大の件数。イベントは1日1件のため、約3か月分になる。 */
const eventsPerPage = '100';

/** ポップアップと投稿の項目。掲示板に項目名を表すクラスがないため、Elementor の部品の番号で見分ける。 */
const fields = {
  eventDate: 'e1fecb8',
  title: '5f7d5d6',
  postedAt: '8917014',
  authorName: '6e03b9e',
  gender: '7faab5a',
  content: '5a8a0d8',
};

const eventsSchema = v.array(v.object({ id: v.number(), title: v.object({ rendered: v.string() }) }));
const popupSchema = v.object({ type: v.literal('success'), content: v.object({ content: v.string() }) });

/** 年月日を YYYY-MM-DD にそろえる。 */
const toDate = ([, year, month, day]: RegExpMatchArray) => `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;

/**
 * 取得日付のイベント、省略した場合は前日・今日・翌日（5:00区切り）のイベントの掲示板を、来店日の順に返す。
 * 掲示板URLのカレンダーは月ごとで、月の変わり目の前日や翌日を含まないことがあるため、イベントの一覧は API から取得する。
 */
export async function fetchHarnesTokyo(
  url: URL,
  access: AccessBbs,
  { targetDate }: AnalysisRange,
  now = new Date(),
): Promise<string[]> {
  const today = businessDate(now);
  const dates = targetDate ? [targetDate] : [addDays(today, -1), today, addDays(today, 1)];

  const listUrl = new URL('/wp-json/wp/v2/event', url);
  listUrl.searchParams.set('per_page', eventsPerPage);
  listUrl.searchParams.set('_fields', 'id,title');
  // 古いイベントは一覧の最初のページにないため、「2026/12/2 朝活水曜」のようなタイトルの日付で検索する。
  if (targetDate) listUrl.searchParams.set('search', targetDate.replace(/-0?/g, '/'));
  const events = parseShape(
    eventsSchema,
    JSON.parse(await access(listUrl.href)),
    '掲示板のイベントの一覧が不正です。',
  ).flatMap(({ id, title }) => {
    const match = title.rendered.match(/^\s*(\d{4})\/(\d{1,2})\/(\d{1,2})(?!\d)/);
    return match ? [{ id, date: toDate(match) }] : [];
  });
  if (!targetDate && !events.length) throw new Error('掲示板のイベントが取得できません。');

  const pages: string[] = [];
  for (const date of dates) {
    // 休業日にはイベントがない。
    for (const event of events.filter(event => event.date === date))
      pages.push(await fetchPopup(url, access, event.id));
  }
  return pages;
}

/** ページ内のスクリプトと同じ方法で、イベントのポップアップの HTML を取得する。投稿は全件が含まれる。 */
async function fetchPopup(url: URL, access: AccessBbs, eventId: number): Promise<string> {
  const form = new URLSearchParams({
    action: 'jet_popup_get_content',
    'data[popup_id]': popupId,
    'data[isJetEngine]': 'true',
    'data[listingSource]': 'posts',
    'data[postId]': String(eventId),
  });
  const json = await access(new URL('/wp-admin/admin-ajax.php', url).href, form);
  return parseShape(popupSchema, JSON.parse(json), '掲示板のイベントの内容が取得できません。').content.content;
}

/**
 * 日ごとのイベントと、そのイベントへの来店予告を表示順に返す。来店日はイベントの日付とする。
 * 何日も前から投稿されるため、取得日付はイベントを選ぶときに使い、投稿日時では絞り込まない。
 * 登録済みの投稿は保存時に除くため、投稿Noでも絞り込まない。
 */
export function parseHarnesTokyo(html: string, excludedAuthors: readonly string[]): ReplyBbs {
  const $ = loadBbsHtml(html);
  const field = (root: ReturnType<CheerioAPI>, id: string) => {
    const element = root.find(`.elementor-element-${id} .jet-listing-dynamic-field__content`);
    if (!element.length) throw new Error('掲示板の投稿の項目が取得できません。');
    return element;
  };
  const text = (root: ReturnType<CheerioAPI>, id: string) => field(root, id).text().trim();

  const date = text($.root(), fields.eventDate).match(/^(\d{4})年(\d{1,2})月(\d{1,2})日/);
  const visitDate = date && toDate(date);
  if (!isCalendarDate(visitDate)) throw new Error('掲示板のイベントの日付が取得できません。');
  // 投稿がないイベントにも、投稿の一覧の枠はある。
  const list = $('.jet-listing-grid__items[data-queried-id]');
  const eventNo = parseInternalNo(list.attr('data-queried-id')?.match(/^(\d+)\|/)?.[1]);

  const posts: ReplyBbs['posts'] = [];
  for (const element of list.children('.jet-listing-grid__item').toArray()) {
    const post = $(element);
    const title = text(post, fields.title);
    const name = text(post, fields.authorName);
    // 店舗は、投稿者名を入力せずに「昼スタッフ」のようなタイトルでお知らせを投稿する。
    if (!name && title.includes('スタッフ')) continue;
    const authorName = eligibleAuthor(name || anonymousName, excludedAuthors);
    if (!authorName) continue;

    const postedAt = text(post, fields.postedAt).match(/^(\d{4})\.(\d{2})\.(\d{2}) (\d{2}):(\d{2})$/);
    posts.push({
      internalNo: parseInternalNo(post.attr('data-post-id')),
      postedAt: postedAt && japanTime(postedAt[1], postedAt[2], postedAt[3], postedAt[4], postedAt[5]),
      authorName,
      // 「(男性)」の形式。未選択の場合は「()」になる。
      authorType: parseGender(text(post, fields.gender).replace(/^\(|\)$/g, '')),
      title,
      // 「夜行きます」とタイトルだけを入力した投稿は、イベントへの返信のタイトルを人数の解析で使わないため、本文としても保存する。
      content: paragraphsText($, field(post, fields.content).find('p')) || title,
      eventNo,
    });
  }
  return { events: [{ internalNo: eventNo, visitDate }], posts };
}
