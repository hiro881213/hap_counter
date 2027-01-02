// AGREEABLE・B_DASH・ARABESQUE と同じ仕組みの掲示板のテストで使う補助処理。テストファイルではないため、テストとしては実行されない。
import assert from 'node:assert/strict';
import type { AccessBbs, AnalysisRange } from '../model/bbs-analytics.ts';

export interface FakeComment {
  no: number;
  date?: string;
  name?: string;
  body?: string;
  /** ログインして投稿した店舗のコメント。 */
  staff?: boolean;
  /** 承認待ちのコメント。本文は .well に入らない。 */
  pending?: boolean;
  replies?: FakeComment[];
}

/** 実際の掲示板と同じ形のコメントを作る。 */
export const commentHtml = ({
  no,
  date = '2026年12月30日 12:00:00',
  name = 'ゆか',
  body = '行きます',
  staff,
  pending,
  replies = [],
}: FakeComment): string =>
  `<li class="comment ${staff ? 'byuser bypostauthor' : 'even'}" id="comment-${no}">
    <div id="div-comment-${no}" class="comment-body">
      <div class="comment-author vcard"><cite class="fn">${name}</cite> <span class="says">より:</span></div>
      ${pending ? '<em class="comment-awaiting-moderation">承認待ちです。</em><br />' : ''}
      <div class="comment-meta commentmetadata"><a href="#comment-${no}">${date}</a>\t\t</div>
      ${pending ? body : `<div class='well well-sm'>${body}</div>`}
      <div class="reply"><a href="#">返信</a></div>
    </div>${replies.length ? `<ul class="children">${replies.map(commentHtml).join('')}</ul>` : ''}</li>`;

/** B_DASH・ARABESQUE と同じ形の、タイトルに開催日を書くスレッドの一覧を作る。 */
export const titledListPage = (
  url: string,
  threads: ReadonlyArray<[no: number, title: string]>,
  lastPage = 1,
): string =>
  `<html><body><ul id="list-topics">${threads
    .map(
      ([no, title]) => `<li class="clearfix u-mb-xl">
        <div class="pull-left"><a href="${url}${no}/"><img alt=""></a></div>
        <div class="h4">${title}</div><div class="small">来店予告	(70)</h2></div>
        <div class="hidden-xs"><p>本日12/1のイベントのお知らせです！！</p></div>
        <div class="u-mt-lg"><a href="${url}${no}/" class="btn btn-sm">詳細を見る</a></div></li>`,
    )
    .join('')}</ul><span class="page-numbers current">1</span>
    <a class="page-numbers" href="#">${lastPage}</a><a class="next page-numbers" href="#">次へ &raquo;</a></body></html>`;

/** titledListPage の一覧から開く、コメントのあるスレッドのページを作る。heading はタイトルの見出しのHTML。 */
export const titledThreadPage = (
  url: string,
  { no, heading, published }: { no: number; heading: string; published: string },
  comments: readonly FakeComment[],
): string =>
  `<html><head><link rel="canonical" href="${url}${no}/" /></head><body>${heading}
    <div class="single-topics-notice-list"><h2 class="h4">${published}のご来店予告</h2>
    <ul class="list-comment">${comments.map(commentHtml).join('')}</ul></div></body></html>`;

/** 一覧のページ（1 が最新）と、どの番号でも同じ内容のスレッドを返す掲示板から取得し、取得したURLの掲示板URLからの相対パスを返す。 */
export async function requestedPaths(
  fetch: (url: URL, access: AccessBbs, range: AnalysisRange, now?: Date) => Promise<string[]>,
  url: URL,
  lists: readonly string[],
  { targetDate, now }: { targetDate?: string; now?: string } = {},
): Promise<string[]> {
  const requested: string[] = [];
  const access = async (href: string) => {
    const path = href.slice(url.href.length);
    requested.push(path);
    const page = path.match(/^page\/(\d+)\/$/)?.[1];
    return path && !page ? '<html></html>' : lists[Number(page ?? 1) - 1];
  };
  const pages = await fetch(url, access, { targetDate }, now ? new Date(now) : undefined);
  // 一覧のページは、解析するページに含めない。
  assert.equal(pages.length, requested.filter(path => /^\d/.test(path)).length);
  return requested;
}
