interface FakePost {
  no: number;
  name: string;
  date: string;
  sex?: string;
  content?: string;
}

export type FakeThread = FakePost & { title?: string; replies?: FakePost[] };

/** RUSK・HONEY_TRAP・FACE・SPEAR の掲示板と同じ構造のページを作る。 */
export function threadBbsHtml(threads: readonly FakeThread[]): string {
  const post = ({ no, name, date, sex = '', content = '行きます' }: FakePost) => `
    <dl class="contributor">
      <dt class="name_block"> <span class="name_text">投稿者：</span> <span class="name">${name}</span> <span class="sex">${sex}</span> </dt>
      <dl>
        <div class="text">
          <font color="#97978d">${content}</font>
        </div>
        <div class="time_block">
          <span class="date_text">投稿日：</span> <span class="date">${date}</span> <span class="number_text">記事番号：</span> <span class="number">${no}</span>
        </div>
      </dl>
    </dl>`;
  const blocks = threads.map(({ title = '(無題)', replies = [], ...thread }) => {
    const items = replies.map(reply => `<dt class="title"> Re: ${title} </dt><dd>${post(reply)}</dd>`);
    return `<dt class="title"><a name="${thread.no}">${title}</a></dt>
      <dd>${post(thread)}<div align=right> </div><dl class="return">${items.join('\n')}</dl>`;
  });
  // 実際の掲示板と同じく、dd は最後のスレッドだけで閉じる。
  return `<section id="contribut_block"><dl class="block_all">${blocks.join('\n')}</dd></dl></section>`;
}

/** 1 を最新とするページを順に返す掲示板。取得したページの番号を requested に残す。 */
export function fakeThreadBbs(pages: readonly (readonly FakeThread[])[]) {
  const requested: number[] = [];
  const access = async (href: string) => {
    const page = Number(new URL(href).searchParams.get('page') ?? 0) / 10 + 1;
    requested.push(page);
    return threadBbsHtml(pages[page - 1] ?? []);
  };
  return { access, requested };
}
