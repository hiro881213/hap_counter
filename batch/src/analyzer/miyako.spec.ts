import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchMiyako, parseMiyako, parsePeriod } from './miyako.ts';

const bbsUrl = new URL('http://members.miyako-cafe-k.jp/');

interface Comment {
  no: number;
  date: string;
  /** 投稿者名の欄のHTML。 */
  name?: string;
  title?: string;
  body?: string;
}

/** 実際の掲示板と同じ形の、スレッドの一覧とコメントのあるページを作る。 */
const topPage = (...entries: Array<[no: number, title: string, date: string, time: string]>) =>
  `<html><body><div id="main_contents">${entries
    .map(
      ([no, title, date, time]) => `<div class="content entry grid_content no_br" id="e${no}">
        <h2 class="entry_header"><a href="http://members.miyako-cafe-k.jp/blog-entry-${no}.html">${title}</a></h2>
        <ul class="entry_date">
          <li>${date}</li>
          <li>${time}</li>
        </ul></div>`,
    )
    .join('')}</div></body></html>`;

const threadPage = (...comments: Comment[]) => `<html><body><div id="cm" class="content">
  <h3 class="sub_header">コメント</h3>
  ${comments
    .map(
      ({ no, date, name = 'ゆか', title = '', body = '行きます' }) => `<div class="sub_content" id="comment${no}">
        <h4 class="sub_title">${title}</h4>
        <div class="sub_body">${body}</div>
        <ul class="sub_footer">
          <li>${date}</li>
          <li>${name} URL</li>
          <li><a href="http://members.miyako-cafe-k.jp/?no=66" title="コメントの編集">編集</a></li>
        </ul>
      </div>`,
    )
    .join('')}
  <div class="form"><h4 class="sub_title">コメントの投稿</h4></div></div></body></html>`;

const december = topPage(
  [66, '22日〜30日　来店予告❤️', '2026/12/20', '10:49'],
  [65, '15日〜21日　来店予告❤️', '2026/12/14', '16:48'],
);

/** 開いたスレッドの番号を返す。 */
async function openedThreads(top: string, { targetDate, now }: { targetDate?: string; now?: string }) {
  const requested: string[] = [];
  const access = async (url: string) => {
    requested.push(url);
    return url === bbsUrl.href ? top : threadPage();
  };
  const pages = await fetchMiyako(bbsUrl, access, { targetDate }, now ? new Date(now) : undefined);
  assert.equal(requested.shift(), bbsUrl.href);
  assert.equal(pages.length, requested.length);
  return requested.map(url => url.match(/^http:\/\/members\.miyako-cafe-k\.jp\/blog-entry-(\d+)\.html$/)?.[1]);
}

test('今日か前日に該当するスレッドを開き、日付は5:00に切り替わる', async () => {
  const opened = (now: string) => openedThreads(december, { now });
  assert.deepEqual(await opened('2026-12-19T12:00:00+09:00'), ['65']);
  // 22日からのスレッドも、投稿された20日から開く。
  assert.deepEqual(await opened('2026-12-20T12:00:00+09:00'), ['66', '65']);
  // 21日までのスレッドは、前日が21日になる22日まで開く。
  assert.deepEqual(await opened('2026-12-23T04:59:59+09:00'), ['66', '65']);
  assert.deepEqual(await opened('2026-12-23T05:00:00+09:00'), ['66']);
  assert.deepEqual(await opened('2027-01-01T04:59:59+09:00'), ['66']);
  assert.deepEqual(await opened('2027-01-01T05:00:00+09:00'), []);
});

test('取得日付を指定した場合は、その日に該当するスレッドだけを開く', async () => {
  const opened = (targetDate: string) => openedThreads(december, { targetDate });
  assert.deepEqual(await opened('2026-12-13'), []);
  assert.deepEqual(await opened('2026-12-19'), ['65']);
  assert.deepEqual(await opened('2026-12-21'), ['66', '65']);
  assert.deepEqual(await opened('2026-12-22'), ['66']);
});

test('スレッドが1つだけの場合と、期間を読めないスレッドは、期間にかかわらず開く', async () => {
  const now = '2027-01-10T12:00:00+09:00';
  assert.deepEqual(await openedThreads(topPage([66, '22日〜30日', '2026/12/20', '10:49']), { now }), ['66']);
  const top = topPage([67, '来店予告❤️', '2027/01/03', '10:00'], [66, '22日〜30日', '2026/12/20', '10:49']);
  assert.deepEqual(await openedThreads(top, { now }), ['67']);
  assert.deepEqual(await openedThreads(top, { targetDate: '2027-01-02' }), []);
});

test('スレッドやコメント欄が見つからない場合は失敗とする', async () => {
  await assert.rejects(openedThreads('<html><body>準備中</body></html>', {}), /スレッドが取得できません/);
  await assert.rejects(openedThreads(topPage([66, '22日〜30日', '', '']), {}), /スレッドの投稿日時が取得できません/);
  assert.throws(() => parseMiyako('<html><body>準備中</body></html>', []), /コメント欄が取得できません/);
});

test('タイトルから、投稿日に近い期間を読み取る', () => {
  const cases: Array<[title: string, postedDate: string, start: string, end: string]> = [
    ['22日〜30日　来店予告❤️', '2026-12-20', '2026-12-22', '2026-12-30'],
    ['１５日～２１日　来店予告', '2026-12-16', '2026-12-15', '2026-12-21'],
    ['31日〜5日　来店予告', '2026-12-30', '2026-12-31', '2027-01-05'],
    ['12/31(木)〜1/5(火)', '2026-12-30', '2026-12-31', '2027-01-05'],
    ['1月2日〜8日', '2026-12-31', '2027-01-02', '2027-01-08'],
    ['1日-7日', '2026-12-31', '2027-01-01', '2027-01-07'],
    ['31日　来店予告', '2026-12-30', '2026-12-31', '2026-12-31'],
  ];
  for (const [title, postedDate, start, end] of cases) {
    assert.deepEqual(parsePeriod(title, postedDate), { start, end }, title);
  }
  assert.equal(parsePeriod('来店予告❤️', '2026-12-20'), null);
  assert.equal(parsePeriod('40日〜50日', '2026-12-20'), null);
});

test('コメントを表示順に返し、店舗・非公開・除外投稿者のコメントを除く', () => {
  const html = threadPage(
    { no: 2982, date: '2026/12/21(22:13)', name: 'ゆあそん', title: '22(火)', body: 'カップルです。<br>よろしく<br>' },
    { no: 2983, date: '2026/12/22(00:16)', name: 'miyako', body: 'ゆあそん様<br>お待ちしております♪' },
    { no: 2984, date: '2026/12/22(11:37)', name: '<a href="mailto:a@example.org">A &amp;S♀</a>', title: 'No title' },
    { no: 2985, date: '2026/12/22(11:38)', name: '', body: 'きてます' },
    { no: 2986, date: '2026/12/22(11:39)', name: '', body: 'このコメントは管理人のみ閲覧できます' },
    { no: 2987, date: '2026/12/22(11:40)', name: '宣伝の人' },
    { no: 2988, date: '2026/12/22(11:41)', name: 'miyakoの友達♂' },
  );
  assert.deepEqual(parseMiyako(html, ['宣伝']), [
    {
      internalNo: '2982',
      postedAt: new Date('2026-12-21T22:13:00+09:00'),
      authorName: 'ゆあそん',
      authorType: 'OTHER',
      title: '22(火)',
      content: 'カップルです。\nよろしく',
    },
    {
      internalNo: '2984',
      postedAt: new Date('2026-12-22T11:37:00+09:00'),
      authorName: 'A &S♀',
      authorType: 'WOMAN',
      title: '',
      content: '行きます',
    },
    {
      internalNo: '2985',
      postedAt: new Date('2026-12-22T11:38:00+09:00'),
      authorName: '名無し',
      authorType: 'OTHER',
      title: '',
      content: 'きてます',
    },
    {
      internalNo: '2988',
      postedAt: new Date('2026-12-22T11:41:00+09:00'),
      authorName: 'miyakoの友達♂',
      authorType: 'MAN',
      title: '',
      content: '行きます',
    },
  ]);
});

test('末尾の「URL」がリンクでも投稿者名に含めず、読めない投稿日時は null にする', () => {
  const html = threadPage({ no: 1, date: '2026/02/30(12:00)' }).replace(
    ' URL</li>',
    ' <a href="https://example.org/">URL</a></li>',
  );
  const [post] = parseMiyako(html, []);
  assert.equal(post.authorName, 'ゆか');
  assert.equal(post.postedAt, null);
});

test('取得日付（5:00区切り）と登録済みの投稿Noで絞り込む', () => {
  const html = threadPage(
    { no: 1, date: '2026/12/22(04:59)' },
    { no: 2, date: '2026/12/22(05:00)' },
    { no: 3, date: '2026/12/23(04:59)' },
    { no: 4, date: '2026/12/23(05:00)' },
  );
  const nos = (range: Parameters<typeof parseMiyako>[2]) => parseMiyako(html, [], range).map(post => post.internalNo);
  assert.deepEqual(nos({ targetDate: '2026-12-22' }), ['2', '3']);
  assert.deepEqual(nos({ latestSavedNo: '2' }), ['3', '4']);
});
