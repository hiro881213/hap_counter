// MADONNA・GENTLY・SECOND_NANBA と同じ仕組みの掲示板のテストで使う補助処理。テストファイルではないため、テストとしては実行されない。

/** 投稿への返信。店舗だけでなく、投稿者本人が返信することもある。 */
const reply = (author: string) => `<div class="reply">
<h3 class="reply">返信 from ${author}</h3>
<h4 class="reply">お待ちしております。<p class="days">投稿日： 2026-12-24 23:52:28</p></h4>
</div>`;

/** 実際の掲示板と同じ形の投稿と、店舗と投稿者の返信を作る。 */
export const article = (no: number, time: string, author = '投稿者', gender = '男性', body = '行きます') => `
<article class="list got">
<h3 class="list"></h3>
<div class="list">
<h3 class="list_name">


<img class="bbs_icon" src="img/icon/masculine.png"\u3000alt="男性アイコン">名前: ${author} (${gender})</h3>
<h4 class="list_txt" style="color: #00a0e9">${body}<p class="days">投稿日： ${time} | 記事番号：${no}</p>
</h4>
<button class="reply_button" data-post-id="${no}">返信</button>
<div class="reply" id="reply_form_${no}" style="display:none;"><form><textarea name="message"></textarea></form></div>
${reply('スタッフ')}
${reply(author)}
</div>
</article>`;

/** 最後のページ番号までのページ送り。 */
export const articlePager = (last: number) =>
  `<ul id="pager" class="clearfix"><li><a href="?page=1&month=12" class="current">1</a></li><li>…</li><li><a href="?page=${last}&month=12">${last}</a></li><li><a href="?page=2&month=12">次へ &raquo;</a></li></ul>`;

/** 2026-12-25 から1日に pagesPerDay ページずつ遡る、1ページ1件・全20ページの掲示板。投稿Noは 100 からページ番号を引いた値にする。 */
export function fakeArticleBbs(pagesPerDay: number) {
  const requested: string[] = [];
  const access = async (href: string) => {
    requested.push(href);
    const index = Number(new URL(href).searchParams.get('page')) - 1;
    const time = `2026-12-${25 - Math.floor(index / pagesPerDay)} ${20 - (index % pagesPerDay)}:00:00`;
    return `<section id="bbs">${article(99 - index, time)}${articlePager(20)}</section>`;
  };
  return { access, requested };
}
