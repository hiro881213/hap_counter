import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchPapillon, papillonPageUrl, parsePapillon } from './papillon.ts';

const url = new URL('https://bar-papillon.net/message');

/** 実際の掲示板と同じ形の来店予告と、店舗の返信を作る。 */
const message = (no: number, time: string, author = '投稿者', icon = 'man.png', body = 'いきます') => `
<div class="main-comment message" id="message${no}">
    <p>${body}</p>
    <div class="name side-by-side">
        <span class="user_name side-by-side">${author}</span>
        <span class="side-by-side">
            <img src="/images/sex/${icon}"  width="15"></span>
        <span class="side-by-side">${time}</span>
        <a href="" class="modify-link" data-id="${no}">編集</a>
    </div>
</div>
<div class="reply-comment message" id="message${no + 1000}">
    <p>${author}さん書き込みありがとうございます！</p>
    <div class="name"><span class="user_name">パピヨン</span>\u3000${time}</div>
</div>`;

const page = (last: number, ...posts: string[]) => `<html><body><section id="message-content">
<p>本日以降の来店予告をご希望の方は<br>イベントページから予告が可能です。</p>${posts.join('')}</section>
<nav><ul class="pagination"><li class="page-item"><a class="page-link" rel="prev">&lsaquo;</a></li>
${Array.from({ length: last }, (_, i) => `<li class="page-item"><a class="page-link" href="${url}?page=${i + 1}">${i + 1}</a></li>`).join('')}
<li class="page-item"><a class="page-link" rel="next">&rsaquo;</a></li></ul></nav></body></html>`;

/** ページを順に返し、取得したページ番号を記録する。 */
const board = (...pages: string[]) => {
  const fetched: number[] = [];
  const access = async (href: string) => {
    const pageNo = Number(new URL(href).searchParams.get('page') ?? 1);
    fetched.push(pageNo);
    return pages[pageNo - 1];
  };
  return { access, fetched };
};

const nos = (html: string, range = {}) => parsePapillon(html, [], range).map(({ internalNo }) => internalNo);

test('来店予告を変換し、店舗の返信と除外投稿者の投稿は対象外とする', () => {
  const html = page(
    1,
    message(5, '2026-12-23 21:59:26', 'N', 'woman.png', 'いきます<br />\n２０時ごろ'),
    message(4, '2026-12-23 21:51:37', '㊙️', 'man_woman.png'),
    message(3, '2026-12-23 21:13:23', 'あ🍅', 'secret.png'),
    message(2, '2026-12-23 20:00:00', 'スタッフA'),
    message(1, '2026-12-23 19:40:20', 'ハル'),
  );
  const posts = parsePapillon(html, ['スタッフ']);
  assert.deepEqual(posts[0], {
    internalNo: '5',
    authorName: 'N',
    authorType: 'WOMAN',
    postedAt: new Date('2026-12-23T12:59:26Z'),
    title: '',
    content: 'いきます\n２０時ごろ',
  });
  assert.deepEqual(
    posts.map(({ internalNo, authorType }) => [internalNo, authorType]),
    [
      ['5', 'WOMAN'],
      ['4', 'CAPPLE'],
      ['3', 'OTHER'],
      ['1', 'MAN'],
    ],
  );
  assert.throws(() => parsePapillon(' ', []), /HTMLが空/);
});

test('取得日付は5:00で区切り、0:00:00 の事前の来店予告は来店日の投稿とする', () => {
  const html = page(
    1,
    message(6, '2026-12-23 05:00:00'),
    message(5, '2026-12-23 04:59:59'),
    message(4, '2026-12-23 00:00:01'),
    message(2, '2026-12-23 00:00:00'),
    message(3, '2026-12-22 23:23:10'),
    message(1, '2026-12-22 00:00:00'),
  );
  assert.deepEqual(nos(html, { targetDate: '2026-12-23' }), ['6', '2']);
  assert.deepEqual(nos(html, { targetDate: '2026-12-22' }), ['5', '4', '3', '1']);
  const reserved = parsePapillon(html, []).find(({ internalNo }) => internalNo === '2');
  assert.deepEqual(reserved?.postedAt, new Date('2026-12-22T20:00:00Z'));
});

test('投稿日時が読めない投稿は日時なしで返し、投稿Noや本文が読めなければ失敗とする', () => {
  const html = page(1, message(2, '2026-02-30 00:00:00'), message(1, '昨日'));
  assert.deepEqual(
    parsePapillon(html, []).map(({ internalNo, postedAt }) => [internalNo, postedAt]),
    [
      ['2', null],
      ['1', null],
    ],
  );
  assert.deepEqual(nos(html, { targetDate: '2026-12-23' }), []);
  const valid = page(1, message(1, '2026-12-23 21:00:00'));
  assert.throws(() => parsePapillon(valid.replace('id="message1"', ''), []), /掲示板内番号が不正/);
  assert.throws(() => parsePapillon(valid.replace('<p>いきます</p>', ''), []), /本文が取得できません/);
});

test('最新のページは掲示板URLのまま、古いページは page を付けて取得する', () => {
  assert.equal(papillonPageUrl(url, 1), url.href);
  assert.equal(papillonPageUrl(url, 3), `${url.href}?page=3`);
});

test('範囲の指定がなければ最新のページだけを取得する', async () => {
  const { access, fetched } = board(page(2, message(1, '2026-12-23 21:00:00')));
  assert.equal((await fetchPapillon(url, access, {})).length, 1);
  assert.deepEqual(fetched, [1]);
});

test('取得日付では、前日の営業日の投稿だけのページを挟んでも、その日の 0:00 より前の投稿まで読む', async () => {
  const pages = [
    page(5, message(9, '2026-12-24 12:00:00')),
    page(5, message(8, '2026-12-23 12:00:00')),
    page(5, message(7, '2026-12-23 03:00:00')),
    page(5, message(2, '2026-12-23 00:00:00'), message(6, '2026-12-22 23:00:00')),
    page(5, message(5, '2026-12-22 22:00:00')),
  ];
  const { access, fetched } = board(...pages);
  assert.deepEqual(await fetchPapillon(url, access, { targetDate: '2026-12-23' }), [pages[1], pages[3]]);
  assert.deepEqual(fetched, [1, 2, 3, 4]);
  // 掲示板にまだない日付は空にし、残っていない古い日付は最後のページで止まる。
  assert.deepEqual(await fetchPapillon(url, access, { targetDate: '2026-12-25' }), []);
  assert.deepEqual(await fetchPapillon(url, access, { targetDate: '2026-12-01' }), []);
});

test('投稿Noまでの解析では、投稿Noが古い事前の来店予告で止まらず、後から表示された予告も対象とする', async () => {
  const pages = [
    // 2 は前回の解析後に表示された予告、7 は前回の最大の投稿No。
    page(4, message(9, '2026-12-24 12:00:00'), message(2, '2026-12-24 00:00:00')),
    page(4, message(8, '2026-12-23 23:00:00'), message(7, '2026-12-23 22:00:00')),
    // 3 は 12/23 の予告で、登録済みの投稿と同じ営業日のため読む。
    page(4, message(3, '2026-12-23 00:00:00'), message(6, '2026-12-22 22:00:00')),
    page(4, message(5, '2026-12-22 21:00:00')),
  ];
  const { access, fetched } = board(...pages);
  const range = { latestSavedNo: '7' };
  const html = await fetchPapillon(url, access, range);
  assert.deepEqual(fetched, [1, 2, 3]);
  assert.deepEqual(
    html.flatMap(text => nos(text, range)),
    ['9', '2', '8', '3'],
  );
});

test('ページ送りがなければ1ページだけ、投稿のないページがあればそこまでで取得を終える', async () => {
  const single = board(page(1, message(9, '2026-12-24 12:00:00')).replace(/<nav>[\s\S]*<\/nav>/, ''));
  await fetchPapillon(url, single.access, { latestSavedNo: '1' });
  assert.deepEqual(single.fetched, [1]);

  const emptied = board(page(3, message(9, '2026-12-24 12:00:00')), page(3), page(3));
  await fetchPapillon(url, emptied.access, { latestSavedNo: '1' });
  assert.deepEqual(emptied.fetched, [1, 2]);
});

test('投稿Noまでの解析で登録済みの投稿が残っていなければ、最後のページまで読む', async () => {
  const { access, fetched } = board(
    page(2, message(9, '2026-12-24 12:00:00')),
    page(2, message(8, '2026-12-23 12:00:00')),
  );
  assert.equal((await fetchPapillon(url, access, { latestSavedNo: '1' })).length, 2);
  assert.deepEqual(fetched, [1, 2]);
});
