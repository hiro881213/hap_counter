import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fakeArticleBbs } from '../analyzer/article-bbs-testing.ts';
import { titledListPage, titledThreadPage } from '../analyzer/daily-thread-bbs-testing.ts';
import { popupHtml } from '../analyzer/harnes-tokyo-testing.ts';
import { threadBbsHtml } from '../analyzer/thread-bbs-testing.ts';
import type { RequestBody } from '../model/bbs-analytics.ts';
import type { BbsPost, ReplyBbs } from '../model/bbs-post.ts';
import { analyzeBbs } from './analyze-bbs.ts';

const id = '550e8400-e29b-41d4-a716-446655440000';
const identifier = 'RED_DRAGON_HONTEN';
const hpBbsUrl = 'https://example.org/bbs';
const store = { id, identifier, hpBbsUrl, recentlyExecuted: false, excludedAuthors: [], latestPostNo: null };

test('指定店舗だけを取得し、解析後もHTMLの原文を返す', async t => {
  const html = '<P class="post">掲示板 &amp; 投稿</P>';
  const findStore = t.mock.fn(async () => store);
  const accessBbs = t.mock.fn(async () => html);
  const saveResult = t.mock.fn(async () => {
    assert.equal(accessBbs.mock.callCount(), 1);
  });
  assert.equal(await analyzeBbs(id.toUpperCase(), { findStore, accessBbs, saveResult }), html);
  assert.deepEqual(
    findStore.mock.calls.map(c => c.arguments),
    [[id]],
  );
  assert.deepEqual(
    accessBbs.mock.calls.map(c => c.arguments),
    [[hpBbsUrl]],
  );
  assert.deepEqual(
    saveResult.mock.calls.map(c => c.arguments),
    [[id, 'SUCCESS', identifier]],
  );
});

test('HIDE_OUT_TEN は除外後の全投稿を履歴より先に保存し、掲示板の取得に失敗したら投稿を保存しない', async t => {
  const identifier = 'HIDE_OUT_TEN';
  const post = {
    nickname: '投稿者',
    number: 42,
    title: '題',
    message: '投稿',
    gender: '女性',
    createdAt: '2026-12-13T22:00:00.437Z',
  };
  const html = JSON.stringify({
    posts: [{ nickname: '本日STAFF担当' }, post, { nickname: 'STAFF' }, { ...post, number: 41, message: '続き' }],
  });
  const savePosts = t.mock.fn(async (_id: string, _posts: readonly BbsPost[], _at: Date) => {
    assert.equal(saveResult.mock.callCount(), 0);
  });
  const saveResult = t.mock.fn(async () => {});
  const options = {
    findStore: async () => ({
      ...store,
      identifier,
      hpBbsUrl: 'https://example.org/path/bbs/?page=5#top',
      excludedAuthors: ['STAFF'],
    }),
    savePosts,
    saveResult,
  };
  const accessBbs = t.mock.fn(async () => html);
  assert.equal(await analyzeBbs(id, { ...options, accessBbs }), html);
  assert.deepEqual(
    accessBbs.mock.calls.map(c => c.arguments),
    [['https://example.org/bbs-api/posts?page=1']],
  );
  await assert.rejects(
    analyzeBbs(id, {
      ...options,
      accessBbs: async () => {
        throw new Error('HTTP 503');
      },
    }),
    /HTTP 503/,
  );
  assert.deepEqual(
    saveResult.mock.calls.map(c => c.arguments),
    [
      [id, 'SUCCESS', identifier],
      [id, 'ERROR', identifier],
    ],
  );
  assert.equal(savePosts.mock.callCount(), 1);
  const [storeId, saved, executedAt] = savePosts.mock.calls[0].arguments;
  assert.equal(storeId, id);
  assert.ok(executedAt instanceof Date);
  const first = {
    internalNo: '42',
    authorName: '投稿者',
    title: '題',
    content: '投稿',
    authorType: 'WOMAN',
    postedAt: new Date(post.createdAt),
  };
  assert.deepEqual(saved, [first, { ...first, internalNo: '41', content: '続き' }]);
});

test('HIDE_OUT_TEN はAPIのURLを組み立てる前に店舗URLを検証する', async t => {
  const identifier = 'HIDE_OUT_TEN';
  const accessBbs = t.mock.fn(async () => '');
  for (const hpBbsUrl of [null, 'file:///bbs', 'https://user@example.org/bbs']) {
    const saveResult = t.mock.fn(async () => {});
    const findStore = async () => ({ ...store, identifier, hpBbsUrl });
    await assert.rejects(analyzeBbs(id, { findStore, accessBbs, saveResult }), /掲示板URL/);
    assert.deepEqual(
      saveResult.mock.calls.map(c => c.arguments),
      [[id, 'ERROR', identifier]],
    );
  }
  assert.equal(accessBbs.mock.callCount(), 0);
});

test('RED_DRAGON_HONTEN_2 は登録済みの投稿Noより新しい投稿を取得して保存し、形式が不正なら失敗を記録する', async t => {
  const identifier = 'RED_DRAGON_HONTEN_2';
  const fields = {
    name: { stringValue: '山田' },
    comment: { stringValue: '行きます' },
    timestamp: { timestampValue: '2026-12-17T11:10:50.363Z' },
  };
  for (const [json, status, saved] of [
    [JSON.stringify([{ document: { fields } }]), 'SUCCESS', [['1797505850363']]],
    ['<!DOCTYPE html>', 'ERROR', []],
  ] as const) {
    const accessBbs = t.mock.fn(async (_url: string, _body?: RequestBody) => json);
    const savePosts = t.mock.fn(async (_id: string, _posts: readonly BbsPost[]) => {});
    const saveResult = t.mock.fn(async () => {});
    const run = analyzeBbs(id, {
      findStore: async () => ({ ...store, identifier, latestPostNo: '1797505850000' }),
      accessBbs,
      savePosts,
      saveResult,
      untilSavedPost: true,
    });
    if (status === 'SUCCESS') assert.equal(await run, json);
    else await assert.rejects(run);
    assert.match(String(accessBbs.mock.calls[0].arguments[1]), /GREATER_THAN.*2026-12-17T11:10:50\.000Z/);
    assert.deepEqual(
      savePosts.mock.calls.map(c => c.arguments[1].map(({ internalNo }) => internalNo)),
      saved,
    );
    assert.deepEqual(
      saveResult.mock.calls.map(c => c.arguments),
      [[id, status, identifier]],
    );
  }
});

test('ESZ は API の最新投稿から取得日付の投稿だけを保存する', async t => {
  const identifier = 'ESZ';
  const visit = (name: string, timestamp: string) => ({ name, gender: 'female', comment: '行きます', timestamp });
  const json = JSON.stringify({
    success: true,
    data: [visit('翌日', '2026-12-18T20:00:00.000Z'), visit('当日', '2026-12-18T10:00:00.000Z')],
  });
  const accessBbs = t.mock.fn(async (_url: string, _body?: RequestBody) => json);
  const savePosts = t.mock.fn(async (_id: string, _posts: readonly BbsPost[]) => {});
  const saveResult = t.mock.fn(async () => {});
  const findStore = async () => ({ ...store, identifier, hpBbsUrl: 'https://esz-osaka-bbs.web.app/' });
  assert.equal(await analyzeBbs(id, { findStore, accessBbs, savePosts, saveResult, targetDate: '2026-12-18' }), json);
  assert.match(accessBbs.mock.calls[0].arguments[0], /getEszOsakaVisits\?limit=100$/);
  assert.deepEqual(
    savePosts.mock.calls.map(c => c.arguments[1].map(({ authorName, authorType }) => [authorName, authorType])),
    [[['当日', 'WOMAN']]],
  );
  assert.deepEqual(
    saveResult.mock.calls.map(c => c.arguments),
    [[id, 'SUCCESS', identifier]],
  );
});

test('ESZ は登録済みの投稿Noより新しい投稿だけを保存する', async t => {
  const identifier = 'ESZ';
  const visit = (name: string, timestamp: string) => ({ name, gender: 'male', comment: '行きます', timestamp });
  const json = JSON.stringify({
    success: true,
    data: [visit('新しい', '2026-12-19T04:07:34.533Z'), visit('登録済み', '2026-12-19T03:57:13.438Z')],
  });
  const savePosts = t.mock.fn(async (_id: string, _posts: readonly BbsPost[]) => {});
  await analyzeBbs(id, {
    findStore: async () => ({ ...store, identifier, latestPostNo: String(Date.parse('2026-12-19T03:57:13.438Z')) }),
    accessBbs: async () => json,
    savePosts,
    saveResult: async () => {},
    untilSavedPost: true,
  });
  assert.deepEqual(
    savePosts.mock.calls.map(c => c.arguments[1].map(({ authorName }) => authorName)),
    [['新しい']],
  );
});

test('DEARS は掲示板URLの最新ページから、除外投稿者を除いた投稿を保存する', async t => {
  const identifier = 'DEARS';
  const box = (no: number, author: string, gender: string) => `<div id="comment-${no}" class="bbs-box">
    <div class="m_bordered bbs_table"><div><div class="bbs-header"><div class="author">${author}</div>
    <div class="type"><div class="data">2026.12.19 23:16</div>
    <div class="gender"><span class="comment-type">${gender}</span></div></div></div></div><p>行きます</p></div></div>`;
  const html = `<div class="comments-content">${box(2, '投稿者', '女性')}<ul class="children">${box(3, 'Dears', '')}</ul>
    <div class="pagination"><span aria-current="page" class="page-numbers current">470</span></div></div>`;
  const accessBbs = t.mock.fn(async () => html);
  const savePosts = t.mock.fn(async (_id: string, _posts: readonly BbsPost[]) => {});
  const saveResult = t.mock.fn(async () => {});
  const findStore = async () => ({
    ...store,
    identifier,
    hpBbsUrl: 'https://example.org/bbs/',
    excludedAuthors: ['Dears'],
  });
  assert.equal(await analyzeBbs(id, { findStore, accessBbs, savePosts, saveResult }), html);
  assert.deepEqual(
    accessBbs.mock.calls.map(c => c.arguments),
    [['https://example.org/bbs/']],
  );
  assert.deepEqual(
    savePosts.mock.calls.map(c =>
      c.arguments[1].map(({ internalNo, authorName, authorType }) => [internalNo, authorName, authorType]),
    ),
    [[['2', '投稿者', 'WOMAN']]],
  );
  assert.deepEqual(
    saveResult.mock.calls.map(c => c.arguments),
    [[id, 'SUCCESS', identifier]],
  );
});

test('ROMANTIC は掲示板URLの最新ページから、店舗の返信と除外投稿者を除いた投稿を保存する', async t => {
  const identifier = 'ROMANTIC';
  const reply = (postId: number, author: string, icon: string) => `<div class="post-${postId} reply type-reply">
    <div class="bbp-reply-content anon"><span class="orig-title"></span><img src="/wp-content/uploads/2025/07/${icon}" class="orig-img">
    <span style="color:#800000"><p>行きます</p></span><div class="orig-meta-box"><span class="bbp-author-name">${author}</span>
    <span class="bbp-reply-post-date">2026/12/20(日) 21:03</span><span class="bbp-reply-permalink">No.1</span></div></div></div>`;
  const html = `<ul class="bbp-replies"><li class="bbp-body">${reply(3, '大阪　RED DRAGON', '%E3%82%A2%E3%82%A4%E3%82%B3%E3%83%B3.png')}
    ${reply(2, '投稿者', 'onna.jpg')}${reply(1, 'スタッフ', 'otoko.jpg')}</li></ul>`;
  const accessBbs = t.mock.fn(async () => html);
  const savePosts = t.mock.fn(async (_id: string, _posts: readonly BbsPost[]) => {});
  const saveResult = t.mock.fn(async () => {});
  const findStore = async () => ({
    ...store,
    identifier,
    hpBbsUrl: 'https://osaka-romantic.com/bbs/',
    excludedAuthors: ['スタッフ'],
  });
  assert.equal(await analyzeBbs(id, { findStore, accessBbs, savePosts, saveResult }), html);
  assert.deepEqual(
    accessBbs.mock.calls.map(c => c.arguments),
    [['https://osaka-romantic.com/bbs/']],
  );
  assert.deepEqual(
    savePosts.mock.calls.map(c =>
      c.arguments[1].map(({ internalNo, authorName, authorType }) => [internalNo, authorName, authorType]),
    ),
    [[['2', '投稿者', 'WOMAN']]],
  );
  assert.deepEqual(
    saveResult.mock.calls.map(c => c.arguments),
    [[id, 'SUCCESS', identifier]],
  );
});

test('PAPILLON は投稿Noまでの解析で、投稿Noが古い事前の来店予告も含め、店舗の返信と除外投稿者を除いて保存する', async t => {
  const message = (no: number, time: string, author: string) => `<div class="main-comment message" id="message${no}">
    <p>いきます</p><div class="name"><span class="user_name">${author}</span>
    <span><img src="/images/sex/man.png"></span><span>${time}</span></div></div>`;
  const html = `<section id="message-content">
    ${message(9, '2026-12-23 21:00:00', '投稿者')}
    <div class="reply-comment message" id="message10"><p>お待ちしてます</p><div class="name"><span class="user_name">パピヨン</span></div></div>
    ${message(8, '2026-12-23 20:00:00', '店舗スタッフ')}
    ${message(3, '2026-12-23 00:00:00', '予告した人')}
    ${message(7, '2026-12-22 23:00:00', '登録済みの人')}</section>`;
  const savePosts = t.mock.fn(async (_id: string, _posts: readonly BbsPost[]) => {});
  const result = await analyzeBbs(id, {
    findStore: async () => ({
      ...store,
      identifier: 'PAPILLON',
      hpBbsUrl: 'https://bar-papillon.net/message',
      excludedAuthors: ['スタッフ'],
      latestPostNo: '7',
    }),
    accessBbs: async () => html,
    savePosts,
    saveResult: async () => {},
    untilSavedPost: true,
  });
  assert.equal(result, html);
  assert.deepEqual(
    savePosts.mock.calls.map(call => call.arguments[1].map(saved => saved.internalNo)),
    [['9', '3']],
  );
});

for (const [identifier, hpBbsUrl] of [
  ['MADONNA', 'https://madonna-bbs.site/?page=1&month=12'],
  ['GENTLY', 'https://nasty-osaka.com/bbs'],
  ['SECOND_NANBA', 'https://second-bbs.com/'],
]) {
  test(`${identifier} は投稿Noまでの解析で、スタッフと除外投稿者を除いて新しい投稿だけを保存する`, async t => {
    const article = (no: number, author: string, gender: string) => `<article class="list got">
    <h3 class="list_name">名前: ${author} (${gender})</h3>
    <h4 class="list_txt">行きます<p class="days">投稿日： 2026-12-24 21:00:00 | 記事番号：${no}</p></h4></article>`;
    const html = `<section id="bbs">${article(11, '投稿者', '男性')}${article(10, '店長', 'スタッフ')}
    ${article(9, 'スタッフA', '女性')}${article(8, '二人', 'カップル')}${article(7, '登録済みの人', '男性')}</section>`;
    const savePosts = t.mock.fn(async (_id: string, _posts: readonly BbsPost[]) => {});
    const result = await analyzeBbs(id, {
      findStore: async () => ({
        ...store,
        identifier,
        hpBbsUrl,
        excludedAuthors: ['スタッフ'],
        latestPostNo: '7',
      }),
      accessBbs: async () => html,
      savePosts,
      saveResult: async () => {},
      untilSavedPost: true,
    });
    assert.equal(result, html);
    assert.deepEqual(
      savePosts.mock.calls.map(call => call.arguments[1].map(saved => saved.internalNo)),
      [['11', '8']],
    );
  });

  test(`${identifier} は取得日付の投稿が複数ページにある場合、全ページの投稿をまとめて保存し、原文を改行でつなぐ`, async t => {
    const { access } = fakeArticleBbs(2);
    const fetched: string[] = [];
    const savePosts = t.mock.fn(async (_id: string, _posts: readonly BbsPost[]) => {});
    const result = await analyzeBbs(id, {
      findStore: async () => ({ ...store, identifier, hpBbsUrl }),
      accessBbs: async href => {
        const html = await access(href);
        fetched.push(html);
        return html;
      },
      savePosts,
      saveResult: async () => {},
      targetDate: '2026-12-25',
    });
    // 3ページ目は前日の投稿のため、結果に含めない。
    assert.equal(fetched.length, 3);
    assert.equal(result, fetched.slice(0, 2).join('\n'));
    assert.deepEqual(
      savePosts.mock.calls.map(call => call.arguments[1].map(saved => saved.internalNo)),
      [['99', '98']],
    );
  });
}

test('440 は投稿Noまでの解析で、店舗のお知らせ・返信・除外投稿者を除いて新しい投稿だけを保存する', async t => {
  const thread = (no: number, author: string, reply = '') => `<article class="txt layer_pop">
    <div id="no${no}" class="threadTitle"><h2>無題</h2></div><div class="user-name">${author}</div>
    <div class="user-meta">2026/12/25 21:00 No.${no}</div><span class="mainText">行きます</span>${reply}</article>`;
  const reply = `<div class="res_waku"><div class="rwi" id="no12"><div class="user-name">440</div>
    <div class="user-meta">2026/12/25 21:30 No.12</div><span class="mainText">いらっしゃいませ。</span></div></div>`;
  const html = `${thread(11, 'な♀', reply)}${thread(10, '440')}${thread(9, '宣伝')}${thread(8, 'かずや')}${thread(7, '登録済み')}`;
  const savePosts = t.mock.fn(async (_id: string, _posts: readonly BbsPost[]) => {});
  const result = await analyzeBbs(id, {
    findStore: async () => ({
      ...store,
      identifier: '440',
      hpBbsUrl: 'https://rara.jp/bar440/',
      excludedAuthors: ['宣伝'],
      latestPostNo: '7',
    }),
    accessBbs: async () => html,
    savePosts,
    saveResult: async () => {},
    untilSavedPost: true,
  });
  assert.equal(result, html);
  assert.deepEqual(
    savePosts.mock.calls.map(call => call.arguments[1].map(saved => saved.internalNo)),
    [['11', '8']],
  );
});

test('MIYAKO は該当するスレッドのコメントから、店舗を除いて新しい投稿だけを保存する', async t => {
  const hpBbsUrl = 'http://members.miyako-cafe-k.jp/';
  const top = `<div id="main_contents"><div class="entry" id="e66"><h2 class="entry_header">来店予告</h2>
    <ul class="entry_date"><li>2026/12/01</li> <li>10:49</li></ul></div></div>`;
  const comment = (no: number, name: string) => `<div class="sub_content" id="comment${no}">
    <h4 class="sub_title"></h4><div class="sub_body">行きます</div>
    <ul class="sub_footer"><li>2026/12/22(12:00)</li><li>${name} URL</li></ul></div>`;
  const thread = `<div id="cm">${comment(7, '登録済み')}${comment(8, 'かずや')}${comment(9, 'miyako')}</div>`;
  const savePosts = t.mock.fn(async (_id: string, _posts: readonly BbsPost[]) => {});
  const result = await analyzeBbs(id, {
    findStore: async () => ({ ...store, identifier: 'MIYAKO', hpBbsUrl, latestPostNo: '7' }),
    accessBbs: async url => (url === hpBbsUrl ? top : thread),
    savePosts,
    saveResult: async () => {},
    untilSavedPost: true,
  });
  assert.equal(result, thread);
  assert.deepEqual(
    savePosts.mock.calls.map(call => call.arguments[1].map(saved => saved.internalNo)),
    [['8']],
  );
});

test('AGREEABLE は日ごとのスレッドをイベントとして、店舗を除いた新しい来店予告を保存する', async t => {
  const hpBbsUrl = 'https://agreeable.bar/topics/';
  const top = `<ul class="postlist"><li><div class="postlist-txt"><p class="postlist-date"><time datetime="2026-12-01"></time></p>
    <a href="${hpBbsUrl}45/"></a></div></li></ul>`;
  const comment = (no: number, name: string) => `<li class="comment" id="comment-${no}"><div class="comment-body">
    <div class="comment-author"><cite class="fn">${name}</cite></div>
    <div class="comment-meta">2026年12月01日 12:00:00</div><div class="well">行きます</div></div></li>`;
  const thread = `<link rel="canonical" href="${hpBbsUrl}45/"><div class="comment"><p class="pagesubttl">2026年12月1日(火)</p>
    <ul class="comment-list">${comment(9, 'たか')}${comment(8, 'たま 来店予告済み')}${comment(7, '登録済み')}</ul></div>`;
  const saveReplies = t.mock.fn(async (_id: string, _bbs: ReplyBbs) => {});
  const result = await analyzeBbs(id, {
    findStore: async () => ({ ...store, identifier: 'AGREEABLE', hpBbsUrl, latestPostNo: '7' }),
    accessBbs: async url => (url === hpBbsUrl ? top : thread),
    savePosts: async () => assert.fail('個別投稿型の表には保存しない'),
    saveReplies,
    saveResult: async () => {},
    untilSavedPost: true,
  });
  assert.equal(result, thread);
  const [{ events, posts }] = saveReplies.mock.calls.map(call => call.arguments[1]);
  assert.deepEqual(events, [{ internalNo: '45', visitDate: '2026-12-01' }]);
  assert.deepEqual(
    posts.map(({ internalNo, authorName, eventNo }) => [internalNo, authorName, eventNo]),
    [
      ['9', 'たか', '45'],
      ['8', 'たま', '45'],
    ],
  );
});

for (const { identifier, heading, expectedNos } of [
  {
    identifier: 'B_DASH',
    heading: '<div class="single-topics-head"><h1>12月1日（火）のB-DASH！！</h1></div>',
    // 登録済みの投稿Noより古い来店予告も保存する。
    expectedNos: ['9', '6'],
  },
  { identifier: 'ARABESQUE', heading: '<h1>【12月1日(火)のお知らせ！】</h1>', expectedNos: ['9'] },
]) {
  test(`${identifier} は日ごとのスレッドをイベントとして、店舗を除いた来店予告を保存する`, async t => {
    // タイトルの日付の年は、現在に最も近い年になる。
    t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T12:00:00+09:00') });
    const top = titledListPage(`${hpBbsUrl}/`, [[45, '12月1日（火）']]);
    const thread = titledThreadPage(`${hpBbsUrl}/`, { no: 45, heading, published: '2026/12/01 火曜日' }, [
      { no: 9, date: '2026年12月1日 11:00:00' },
      { no: 8, staff: true },
      { no: 6, date: '2026年12月1日 10:00:00' },
    ]);
    const saveReplies = t.mock.fn(async (_id: string, _bbs: ReplyBbs) => {});
    const result = await analyzeBbs(id, {
      findStore: async () => ({ ...store, identifier, latestPostNo: '7' }),
      accessBbs: async url => (url === hpBbsUrl ? top : thread),
      savePosts: async () => assert.fail('個別投稿型の表には保存しない'),
      saveReplies,
      saveResult: async () => {},
      untilSavedPost: true,
    });
    assert.equal(result, thread);
    const [{ events, posts }] = saveReplies.mock.calls.map(call => call.arguments[1]);
    assert.deepEqual(events, [{ internalNo: '45', visitDate: '2026-12-01' }]);
    assert.deepEqual(
      posts.map(({ internalNo, eventNo }) => [internalNo, eventNo]),
      expectedNos.map(no => [no, '45']),
    );
  });
}

test('ARABESQUE は日付のないお知らせだけの日は、投稿を保存せず空の内容で成功とする', async t => {
  const saveResult = t.mock.fn(async () => {});
  const result = await analyzeBbs(id, {
    findStore: async () => ({ ...store, identifier: 'ARABESQUE' }),
    accessBbs: async () => titledListPage(`${hpBbsUrl}/`, [[44, '【年始のお知らせ】']]),
    saveReplies: async () => assert.fail('投稿がない日は保存しない'),
    saveResult,
  });
  assert.equal(result, '');
  assert.deepEqual(
    saveResult.mock.calls.map(call => call.arguments),
    [[id, 'SUCCESS', 'ARABESQUE']],
  );
});

test('HARNES_TOKYO は日ごとのイベントと来店予告をまとめて保存し、登録済みの投稿Noより古い投稿も含める', async t => {
  const pages = new Map([
    ['45', popupHtml([{ no: 9 }, { no: 6 }], { no: 45, date: '2026年12月1日(火)' })],
    ['46', popupHtml([{ no: 8 }], { no: 46, date: '2026年12月1日(火)' })],
  ]);
  const saveReplies = t.mock.fn(async (_id: string, _bbs: ReplyBbs) => {});
  const result = await analyzeBbs(id, {
    findStore: async () => ({
      ...store,
      identifier: 'HARNES_TOKYO',
      hpBbsUrl: 'https://harnes.tokyo/event-calendar/',
      latestPostNo: '7',
    }),
    accessBbs: async (_url, body) =>
      body instanceof URLSearchParams
        ? JSON.stringify({ type: 'success', content: { content: pages.get(body.get('data[postId]')!) } })
        : JSON.stringify([...pages.keys()].map(no => ({ id: Number(no), title: { rendered: '2026/12/1　通常' } }))),
    savePosts: async () => assert.fail('個別投稿型の表には保存しない'),
    saveReplies,
    saveResult: async () => {},
    targetDate: '2026-12-01',
  });
  assert.equal(result, [...pages.values()].join('\n'));
  const [{ events, posts }] = saveReplies.mock.calls.map(call => call.arguments[1]);
  assert.deepEqual(
    events.map(event => event.internalNo),
    ['45', '46'],
  );
  assert.deepEqual(
    posts.map(({ internalNo, eventNo }) => [internalNo, eventNo]),
    [
      ['9', '45'],
      ['6', '45'],
      ['8', '46'],
    ],
  );
});

test('SCARLET_TOKYO は3日分の来店予告をまとめて保存し、途中の日で失敗したら保存しない', async t => {
  const page = (url: string) => {
    const date = new URL(url).searchParams.get('date')!;
    const createdAt = `${date}T03:00:00.000Z`;
    return JSON.stringify({
      success: true,
      data: [{ PK: `THREAD#${date}`, name: 'もも', gender: 'FEMALE', body: '行きます', createdAt }],
    });
  };
  const saveReplies = t.mock.fn(async (_id: string, _bbs: ReplyBbs) => {});
  const saveResult = t.mock.fn(async (_id: string, _status: string) => {});
  const run = (accessBbs: (url: string) => Promise<string>) =>
    analyzeBbs(id, {
      findStore: async () => ({
        ...store,
        identifier: 'SCARLET_TOKYO',
        hpBbsUrl: 'https://scarlet.tokyo/',
        // 登録済みの最大の投稿Noより古い投稿も、未登録なら保存する。
        latestPostNo: '9999999999999',
      }),
      accessBbs,
      savePosts: async () => assert.fail('個別投稿型の表には保存しない'),
      saveReplies,
      saveResult,
      untilSavedPost: true,
    });

  const urls: string[] = [];
  const result = await run(async url => {
    urls.push(url);
    return page(url);
  });
  assert.equal(urls.length, 3);
  assert.deepEqual(
    JSON.parse(result!),
    urls.map(url => JSON.parse(page(url))),
  );
  const [{ events, posts }] = saveReplies.mock.calls.map(call => call.arguments[1]);
  assert.deepEqual(
    events.map(event => event.visitDate),
    urls.map(url => new URL(url).searchParams.get('date')),
  );
  assert.deepEqual(
    posts.map(post => post.eventNo),
    events.map(event => event.internalNo),
  );

  let count = 0;
  await assert.rejects(
    run(async url => (++count === 3 ? '{"success":false}' : page(url))),
    /投稿データの形式が不正です/,
  );
  assert.equal(saveReplies.mock.callCount(), 1);
  assert.deepEqual(
    saveResult.mock.calls.map(call => call.arguments[1]),
    ['SUCCESS', 'ERROR'],
  );
});

test('FILT は来店日ごとのスレッドと返信を全ページ分まとめて保存し、途中のページで失敗したら保存しない', async t => {
  const hpBbsUrl = 'https://filtshibuya.com/bbs/';
  const page = (eventNo: number, visitDate: string, ...replyNos: number[]) => `<div class="bbs-list">
    <article class="bbs-item" id="bbs-${eventNo}" data-visit-date="${visitDate}">${replyNos
      .map(
        no => `<div class="bbs-preview__row" id="bbs-reply-${no}">
          <span class="bbs-preview__author">投稿者：もも（女性）</span>
          <span class="bbs-preview__date">2026/12/01(火) 12:00</span>
          <div class="bbs-preview__body">行きます</div></div>`,
      )
      .join('')}</article>
    <nav class="bbs-pagination"><a class="bbs-page">1</a><a class="bbs-page">2</a></nav></div>`;
  const first = page(45, '2026-12-02', 9, 8);
  const second = page(44, '2026-12-01', 8, 7);
  const saveReplies = t.mock.fn(async (_id: string, _bbs: ReplyBbs) => {});
  const saveResult = t.mock.fn(async (_id: string, _status: string) => {});
  const run = (accessBbs: (url: string) => Promise<string>) =>
    analyzeBbs(id, {
      findStore: async () => ({ ...store, identifier: 'FILT', hpBbsUrl, latestPostNo: '7' }),
      accessBbs,
      savePosts: async () => assert.fail('個別投稿型の表には保存しない'),
      saveReplies,
      saveResult,
      untilSavedPost: true,
    });
  assert.equal(await run(async url => (url === `${hpBbsUrl}?archive=1` ? first : second)), `${first}\n${second}`);
  const [{ events, posts }] = saveReplies.mock.calls.map(call => call.arguments[1]);
  assert.deepEqual(events, [
    { internalNo: '45', visitDate: '2026-12-02' },
    { internalNo: '44', visitDate: '2026-12-01' },
  ]);
  assert.deepEqual(posts.map(({ internalNo }) => internalNo).sort(), ['7', '8', '9']);

  await assert.rejects(
    run(async url => {
      if (url === `${hpBbsUrl}?archive=1`) return first;
      throw new Error('取得失敗');
    }),
    /取得失敗/,
  );
  assert.equal(saveReplies.mock.callCount(), 1);
  assert.deepEqual(
    saveResult.mock.calls.map(call => call.arguments[1]),
    ['SUCCESS', 'ERROR'],
  );
});

test('KURONEKO は Firestore の投稿から、しろねこ（昼）への投稿も含め除外投稿者を除いて保存する', async t => {
  const identifier = 'KURONEKO';
  // 投稿Noは投稿日時のミリ秒なので、投稿ごとに日時を変える。
  const document = (name: string, venue: string, timestampValue: string) => ({
    document: {
      fields: {
        name: { stringValue: name },
        gender: { stringValue: 'female' },
        comment: { stringValue: '伺います' },
        timestamp: { timestampValue },
        visitVenue: { stringValue: venue },
      },
    },
  });
  const json = JSON.stringify([
    document('なな', 'kuroneko', '2026-12-19T18:21:13.329Z'),
    document('しろ', 'shironeko', '2026-12-19T02:06:24.719Z'),
    document('スタッフ', 'kuroneko', '2026-12-19T14:22:29.154Z'),
  ]);
  const accessBbs = t.mock.fn(async (_url: string, _body?: RequestBody) => json);
  const savePosts = t.mock.fn(async (_id: string, _posts: readonly BbsPost[]) => {});
  const saveResult = t.mock.fn(async () => {});
  const findStore = async () => ({
    ...store,
    identifier,
    hpBbsUrl: 'https://www.kuroneko.site/bbs?page=1',
    excludedAuthors: ['スタッフ'],
  });
  assert.equal(await analyzeBbs(id, { findStore, accessBbs, savePosts, saveResult }), json);
  assert.match(accessBbs.mock.calls[0].arguments[0], /nemovisit-8f90e/);
  assert.deepEqual(
    savePosts.mock.calls.map(c => c.arguments[1].map(({ authorName, authorType }) => [authorName, authorType])),
    [
      [
        ['なな', 'WOMAN'],
        ['しろ', 'WOMAN'],
      ],
    ],
  );
  assert.deepEqual(
    saveResult.mock.calls.map(c => c.arguments),
    [[id, 'SUCCESS', identifier]],
  );
});

test('EVE は取得日付を含む掲示板の2つの営業日から、管理人の投稿と転載を除いたその日の投稿を保存し、転載だけの日は何も保存せず成功とする', async t => {
  const identifier = 'EVE';
  const post = (nickname: string, createdAt: string, { isAdmin = false, source = 'local' } = {}) => ({
    id: nickname,
    nickname,
    gender: isAdmin ? '管理人' : '女性',
    comment: '行きます',
    createdAt,
    isAdmin,
    source,
    replies: [],
  });
  const response = (dateKey: string, posts: unknown[]) =>
    JSON.stringify({
      posts,
      settings: { businessResetTime: '04:00' },
      currentBusinessDate: '2026-12-20',
      reqDateKey: dateKey,
    });
  const reposted = { source: 'Romantic BBS' };
  const days: Record<string, string> = {
    today: response('2026-12-20', [post('今日の転載', '2026-12-20T12:00:00.000Z', reposted)]),
    '2026-12-18': response('2026-12-18', [
      post('当日', '2026-12-18T12:00:00.000Z'),
      post('転載', '2026-12-18T11:00:00.000Z', reposted),
      post('管理人', '2026-12-18T01:00:00.000Z', { isAdmin: true }),
      post('前日4:30', '2026-12-17T19:30:00.000Z'),
    ]),
    '2026-12-19': response('2026-12-19', [
      post('翌日5:00', '2026-12-18T20:00:00.000Z'),
      post('翌日4:30', '2026-12-18T19:30:00.000Z'),
    ]),
  };
  const accessBbs = t.mock.fn(async (url: string) => days[new URL(url).searchParams.get('dateKey') ?? ''] ?? '');
  const savePosts = t.mock.fn(async (_id: string, _posts: readonly BbsPost[]) => {});
  const saveResult = t.mock.fn(async () => {});
  const findStore = async () => ({ ...store, identifier, hpBbsUrl: 'https://bar-eve-bbs.netlify.app/' });
  const html = await analyzeBbs(id, { findStore, accessBbs, savePosts, saveResult, targetDate: '2026-12-18' });
  assert.deepEqual(JSON.parse(html ?? ''), [JSON.parse(days['2026-12-18']), JSON.parse(days['2026-12-19'])]);
  assert.deepEqual(
    savePosts.mock.calls.map(c => c.arguments[1].map(({ authorName }) => authorName)),
    [['当日', '翌日4:30']],
  );

  await analyzeBbs(id, { findStore, accessBbs, savePosts, saveResult, targetDate: '2026-12-20' });
  assert.equal(savePosts.mock.callCount(), 1);
  assert.deepEqual(
    saveResult.mock.calls.map(c => c.arguments),
    [
      [id, 'SUCCESS', identifier],
      [id, 'SUCCESS', identifier],
    ],
  );
});

test('未対応・未設定の識別子は掲示板にアクセスせず ERROR を1件保存する', async t => {
  const accessBbs = t.mock.fn(async () => '');
  for (const [identifier, error] of [
    ['RED_DRAGON', /対応していない識別子です: RED_DRAGON$/],
    ['red_dragon_honten', /対応していない識別子/],
    [null, /識別子が設定されていません/],
  ] as const) {
    const saveResult = t.mock.fn(async () => {});
    const findStore = async () => ({ ...store, identifier });
    await assert.rejects(analyzeBbs(id, { findStore, accessBbs, saveResult }), error);
    assert.deepEqual(
      saveResult.mock.calls.map(c => c.arguments),
      [[id, 'ERROR', identifier]],
    );
  }
  assert.equal(accessBbs.mock.callCount(), 0);
});

test('存在しない店舗はアクセスも保存もしない', async t => {
  const accessBbs = t.mock.fn(async () => '');
  const saveResult = t.mock.fn(async () => {});
  await assert.rejects(analyzeBbs(id, { findStore: async () => undefined, accessBbs, saveResult }), /見つかりません/);
  assert.equal(accessBbs.mock.callCount(), 0);
  assert.equal(saveResult.mock.callCount(), 0);
});

test('URL未設定・非対応URL・通信失敗・空の掲示板は ERROR を1件保存する', async t => {
  for (const [url, error] of [
    [undefined, /設定されていません/],
    ['file:///tmp/bbs', /対応していない/],
    [hpBbsUrl, /HTTP 404/],
    [hpBbsUrl + '/empty', /HTMLが空/],
  ] as const) {
    const accessBbs = t.mock.fn(async () => {
      if (url === hpBbsUrl) throw new Error('HTTP 404');
      return ' <!-- empty --> ';
    });
    const saveResult = t.mock.fn(async () => {});
    await assert.rejects(
      analyzeBbs(id, { findStore: async () => ({ ...store, hpBbsUrl: url }), accessBbs, saveResult }),
      error,
    );
    assert.equal(accessBbs.mock.callCount(), url?.startsWith('https:') ? 1 : 0);
    assert.deepEqual(
      saveResult.mock.calls.map(c => c.arguments),
      [[id, 'ERROR', identifier]],
    );
  }
});

test('SUCCESS の保存が失敗しても ERROR を保存しない', async t => {
  const saveResult = t.mock.fn(async () => {
    throw new Error('DB error');
  });
  await assert.rejects(
    analyzeBbs(id, { findStore: async () => store, accessBbs: async () => '<p>掲示板</p>', saveResult }),
    /保存できませんでした.*DB error/,
  );
  assert.deepEqual(
    saveResult.mock.calls.map(c => c.arguments),
    [[id, 'SUCCESS', identifier]],
  );
});

test('店舗取得後、3分未満なら解析処理の選択前にスキップし、false なら実行する', async t => {
  const accessBbs = t.mock.fn(async () => '<p>掲示板</p>');
  const saveResult = t.mock.fn(async () => {});
  const recent = { ...store, recentlyExecuted: true };
  await analyzeBbs(id, { findStore: async () => ({ ...recent, hpBbsUrl: null }), accessBbs, saveResult });
  assert.equal(saveResult.mock.callCount(), 0);
  await analyzeBbs(id, { findStore: async () => recent, accessBbs, saveResult, skipRecentSuccess: false });
  assert.equal(accessBbs.mock.callCount(), 1);
  assert.equal(saveResult.mock.callCount(), 1);
});

test('解析と履歴保存の両方が失敗した場合に両方の原因を残す', async () => {
  await assert.rejects(
    analyzeBbs(id, {
      findStore: async () => store,
      accessBbs: async () => {
        throw new Error('HTTP 503');
      },
      saveResult: async () => {
        throw new Error('DB error');
      },
    }),
    /HTTP 503.*DB error/,
  );
});

test('除外対象だけなら投稿を保存せず、元のHTMLを返す', async t => {
  const html = '<div class="art"><div class="art-info"><b>夜の店長</b></div></div>';
  const savePosts = t.mock.fn(async () => {});
  const result = await analyzeBbs(id, {
    findStore: async () => ({ ...store, excludedAuthors: ['店長'] }),
    accessBbs: async () => html,
    savePosts,
    saveResult: async () => {},
  });
  assert.equal(result, html);
  assert.equal(savePosts.mock.callCount(), 0);
});

test('先頭の投稿保存が完了してから成功または失敗の履歴を記録する', async () => {
  const html = `<div class="art"><strong>予定</strong>
    <div class="art-info"><b>山田</b><span class="num">No. 123</span></div>
    <p><span style="color:#123456">行きます</span></p></div>`;
  for (const fail of [false, true]) {
    const steps: string[] = [];
    const result = analyzeBbs(id, {
      findStore: async () => store,
      accessBbs: async () => html,
      savePosts: async (storeId, [post]) => {
        assert.equal(storeId, id);
        assert.equal(post.internalNo, '123');
        await Promise.resolve();
        steps.push('post');
        if (fail) throw new Error('投稿保存失敗');
      },
      saveResult: async (_, status) => {
        steps.push(status);
      },
    });
    if (fail) await assert.rejects(result, /投稿保存失敗/);
    else assert.equal(await result, html);
    assert.deepEqual(steps, ['post', fail ? 'ERROR' : 'SUCCESS']);
  }
});

test('除外名に部分一致する投稿を除き、残りの投稿をすべて保存する', async t => {
  const html = ['店長＠イベント', '本日スタッフ担当', '副店長', '山田', '佐藤']
    .map(
      (author, index) => `<div class="art">
      <div class="art-info"><b>${author}</b><span class="num">${index + 1}</span></div>
      <strong>予定</strong><p><span style="color:#123456">行きます</span></p>
    </div>`,
    )
    .join('');
  const startedAt = new Date('2026-12-13T10:00:00Z');
  t.mock.timers.enable({ apis: ['Date'], now: startedAt });
  const savePosts = t.mock.fn(async () => {});
  await analyzeBbs(id, {
    findStore: async () => ({ ...store, excludedAuthors: ['店長', 'スタッフ'] }),
    accessBbs: async () => {
      t.mock.timers.tick(5000);
      return html;
    },
    savePosts,
    saveResult: async () => {},
  });
  assert.deepEqual(
    savePosts.mock.calls.map(call => call.arguments),
    [
      [
        id,
        [
          {
            internalNo: '4',
            authorName: '山田',
            authorType: 'OTHER',
            postedAt: null,
            title: '予定',
            content: '行きます',
          },
          {
            internalNo: '5',
            authorName: '佐藤',
            authorType: 'OTHER',
            postedAt: null,
            title: '予定',
            content: '行きます',
          },
        ],
        startedAt,
      ],
    ],
  );
});

test('HIDE_OUT_TEN は空配列なら成功、不正なJSONなら失敗を記録し、投稿は保存しない', async t => {
  const identifier = 'HIDE_OUT_TEN';
  const savePosts = t.mock.fn(async () => {});
  const saveResult = t.mock.fn(async () => {});
  const options = { findStore: async () => ({ ...store, identifier }), savePosts, saveResult };
  const empty = '{"posts":[]}';
  assert.equal(await analyzeBbs(id, { ...options, accessBbs: async () => empty }), empty);
  await assert.rejects(analyzeBbs(id, { ...options, accessBbs: async () => '{' }), SyntaxError);
  assert.equal(savePosts.mock.callCount(), 0);
  assert.deepEqual(
    saveResult.mock.calls.map(call => call.arguments),
    [
      [id, 'SUCCESS', identifier],
      [id, 'ERROR', identifier],
    ],
  );
});

test('HIDE_OUT_TEN は後続の投稿が不正なら先頭の投稿も保存せず失敗を記録する', async t => {
  const identifier = 'HIDE_OUT_TEN';
  const post = { nickname: '投稿者', number: 42, title: '題', message: '本文' };
  const savePosts = t.mock.fn(async () => {});
  const saveResult = t.mock.fn(async () => {});
  await assert.rejects(
    analyzeBbs(id, {
      findStore: async () => ({ ...store, identifier }),
      accessBbs: async () => JSON.stringify({ posts: [post, { ...post, number: null }] }),
      savePosts,
      saveResult,
    }),
    /掲示板内番号/,
  );
  assert.equal(savePosts.mock.callCount(), 0);
  assert.deepEqual(
    saveResult.mock.calls.map(call => call.arguments),
    [[id, 'ERROR', identifier]],
  );
});

test('取得日付の投稿だけを保存し、その日のページがなければ投稿を保存せず空の内容で成功とする', async t => {
  const identifier = 'HIDE_OUT_TEN';
  const post = { nickname: '投稿者', title: '題', message: '本文' };
  const html = JSON.stringify({
    totalPages: 1,
    posts: [
      { ...post, number: 3, createdAt: '2026-12-17T04:59:00+09:00' },
      { ...post, number: 2, createdAt: '2026-12-16T05:00:00+09:00' },
      { ...post, number: 1, createdAt: '2026-12-16T04:59:00+09:00' },
    ],
  });
  const savePosts = t.mock.fn(async (_id: string, _posts: readonly BbsPost[]) => {});
  const saveResult = t.mock.fn(async () => {});
  const run = (targetDate: string) =>
    analyzeBbs(id, {
      findStore: async () => ({ ...store, identifier }),
      accessBbs: async () => html,
      savePosts,
      saveResult,
      targetDate,
    });
  assert.equal(await run('2026-12-16'), html);
  assert.deepEqual(
    savePosts.mock.calls.map(call => call.arguments[1].map(saved => saved.internalNo)),
    [['3', '2']],
  );
  assert.equal(await run('2026-12-10'), '');
  assert.equal(savePosts.mock.callCount(), 1);
  assert.deepEqual(
    saveResult.mock.calls.map(call => call.arguments),
    [
      [id, 'SUCCESS', identifier],
      [id, 'SUCCESS', identifier],
    ],
  );
});

test('取得日付の投稿が複数ページにある場合は、全ページの投稿をまとめて保存し、JSONの配列を返す', async t => {
  const post = { nickname: '投稿者', title: '題', message: '本文' };
  const page = (posts: Array<[number, string]>) =>
    JSON.stringify({
      totalPages: 3,
      posts: posts.map(([number, createdAt]) => ({ ...post, number, createdAt: `${createdAt}+09:00` })),
    });
  const pages = [
    page([[4, '2026-12-16T20:00:00']]),
    page([
      [3, '2026-12-16T06:00:00'],
      [2, '2026-12-15T20:00:00'],
    ]),
    page([[1, '2026-12-15T06:00:00']]),
  ];
  const savePosts = t.mock.fn(async (_id: string, _posts: readonly BbsPost[]) => {});
  const html = await analyzeBbs(id, {
    findStore: async () => ({ ...store, identifier: 'HIDE_OUT_TEN' }),
    accessBbs: async url => pages[Number(new URL(url).searchParams.get('page')) - 1],
    savePosts,
    saveResult: async () => {},
    targetDate: '2026-12-16',
  });
  assert.deepEqual(JSON.parse(html ?? ''), [JSON.parse(pages[0]), JSON.parse(pages[1])]);
  assert.deepEqual(
    savePosts.mock.calls.map(call => call.arguments[1].map(saved => saved.internalNo)),
    [['4', '3']],
  );
});

test('RED_DRAGON_HONTEN の投稿Noまでの解析では、ページのずれで重複した投稿を1件にまとめ、原文を改行でつなぐ', async t => {
  const article = (number: number) => `<div class="art"><strong>予定</strong>
        <div class="art-info"><b>山田</b><span class="num">${number}</span></div>
        <p><span style="color:#123456">行きます</span></p></div>`;
  // 1ページ目の取得後に投稿が増え、2ページ目の先頭に 8 がもう一度現れる。
  const pages = [
    [9, 8],
    [8, 7, 6],
    [5, 4],
  ].map(numbers => numbers.map(article).join(''));
  const accessBbs = t.mock.fn(async (url: string) => pages[Number(new URL(url).searchParams.get('pg') ?? 0) / 10]);
  const savePosts = t.mock.fn(async (_id: string, _posts: readonly BbsPost[]) => {});
  const result = await analyzeBbs(id, {
    findStore: async () => ({ ...store, latestPostNo: '5' }),
    accessBbs,
    savePosts,
    saveResult: async () => {},
    untilSavedPost: true,
  });
  assert.equal(result, pages.join('\n'));
  assert.deepEqual(
    accessBbs.mock.calls.map(call => call.arguments[0]),
    [hpBbsUrl, `${hpBbsUrl}?pg=10&bbs=0`, `${hpBbsUrl}?pg=20&bbs=0`],
  );
  assert.deepEqual(
    savePosts.mock.calls.map(call => call.arguments[1].map(saved => saved.internalNo)),
    [['9', '8', '7', '6']],
  );
});

test('投稿Noまでの解析では、登録済みの最大の投稿Noより新しい投稿を全ページ分まとめて保存する', async t => {
  const post = { nickname: '投稿者', title: '題', message: '本文' };
  const numbers = [
    [8, 10, 9],
    [5, 7, 6],
    [2, 4, 3],
  ];
  const pages = numbers.map(page =>
    JSON.stringify({ totalPages: numbers.length, posts: page.map(number => ({ ...post, number })) }),
  );
  const accessBbs = t.mock.fn(async (url: string) => pages[Number(new URL(url).searchParams.get('page')) - 1]);
  const savePosts = t.mock.fn(async (_id: string, _posts: readonly BbsPost[]) => {});
  const run = (latestPostNo: string | null, access: (url: string) => Promise<string> = accessBbs) =>
    analyzeBbs(id, {
      findStore: async () => ({ ...store, identifier: 'HIDE_OUT_TEN', latestPostNo }),
      accessBbs: access,
      savePosts,
      saveResult: async () => {},
      untilSavedPost: true,
    });
  const saved = () => savePosts.mock.calls.map(call => call.arguments[1].map(({ internalNo }) => internalNo));

  assert.deepEqual(JSON.parse((await run('6')) ?? ''), [JSON.parse(pages[0]), JSON.parse(pages[1])]);
  assert.deepEqual(saved(), [['8', '10', '9', '7']]);
  assert.equal(accessBbs.mock.callCount(), 2);

  // 新しい投稿がなければ保存しない。
  assert.equal(await run('10'), pages[0]);
  assert.equal(savePosts.mock.callCount(), 1);

  // 途中のページで失敗したら、取得済みの投稿も保存しない。
  await assert.rejects(
    run('3', async url => {
      if (url.endsWith('page=2')) throw new Error('HTTP 503');
      return accessBbs(url);
    }),
    /HTTP 503/,
  );
  assert.equal(savePosts.mock.callCount(), 1);

  // 登録済みの投稿がなければ最新のページだけを保存する。
  assert.equal(await run(null), pages[0]);
  assert.deepEqual(saved()[1], ['8', '10', '9']);
});

for (const { identifier, staffName, excludedAuthors } of [
  { identifier: 'RUSK', staffName: 'BAR RUSK', excludedAuthors: ['BAR RUSK'] },
  { identifier: 'HONEY_TRAP', staffName: 'Honey Trap', excludedAuthors: [] },
  { identifier: 'FACE', staffName: 'BARフェイス', excludedAuthors: [] },
  { identifier: 'SPEAR', staffName: 'BAR SPEAR', excludedAuthors: [] },
]) {
  test(`${identifier} は全ページのイベントと投稿を1件ずつにまとめて履歴より先に保存し、途中のページで失敗したら保存しない`, async t => {
    const date = '2026/12/27(Sun) 23:00:00';
    const event = {
      no: 10,
      name: staffName,
      title: '12月28日(月)の営業',
      date,
      replies: [{ no: 11, name: '花子', sex: '(女性)', date }],
    };
    const visitor = (no: number) => ({ no, name: `客${no}`, sex: '(男性)', date });
    // 取得の途中で投稿が増えると、イベントのスレッドも通常の投稿も次のページに再び現れる。
    const pages = [[event, visitor(20)], [event, visitor(20), visitor(15)], [visitor(9)]].map(threadBbsHtml);
    const accessBbs = async (url: string) => pages[Number(new URL(url).searchParams.get('page') ?? 0) / 10];
    const saveResult = t.mock.fn(async (..._args: unknown[]) => {});
    const saveReplies = t.mock.fn(async (_id: string, _bbs: ReplyBbs, _at: Date) => {
      assert.equal(saveResult.mock.callCount(), 0);
    });
    const options = {
      findStore: async () => ({ ...store, identifier, excludedAuthors, latestPostNo: '9' }),
      savePosts: async () => assert.fail('個別投稿型の投稿として保存しない'),
      saveReplies,
      saveResult,
      untilSavedPost: true,
    };
    assert.equal(await analyzeBbs(id, { ...options, accessBbs }), pages.join('\n'));
    assert.equal(saveReplies.mock.callCount(), 1);
    const [storeId, { events, posts }] = saveReplies.mock.calls[0].arguments;
    assert.equal(storeId, id);
    assert.deepEqual(events, [{ internalNo: '10', visitDate: '2026-12-28' }]);
    assert.deepEqual(
      posts.map(({ internalNo, eventNo }) => [internalNo, eventNo]),
      [
        ['11', '10'],
        ['20', null],
        ['15', null],
        ['9', null],
      ],
    );

    await assert.rejects(
      analyzeBbs(id, {
        ...options,
        accessBbs: async url => {
          if (url.includes('page=')) throw new Error('HTTP 503');
          return pages[0];
        },
      }),
      /HTTP 503/,
    );
    assert.equal(saveReplies.mock.callCount(), 1);
    assert.deepEqual(
      saveResult.mock.calls.map(call => call.arguments[1]),
      ['SUCCESS', 'ERROR'],
    );
  });
}
