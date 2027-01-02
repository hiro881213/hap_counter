// HARNES_TOKYO の掲示板のテストで使う補助処理。テストファイルではないため、テストとしては実行されない。
export interface FakePost {
  no: number;
  date?: string;
  title?: string;
  name?: string;
  gender?: string;
  body?: string;
}

const field = (id: string, value: string) => `
  <div class="elementor-element elementor-element-${id} elementor-widget" data-id="${id}"><div class="elementor-widget-container">
    <div class="jet-listing jet-listing-dynamic-field display-inline"><div class="jet-listing-dynamic-field__inline-wrap"><div class="jet-listing-dynamic-field__content" >${value}</div></div></div>
  </div></div>`;

const postHtml = ({
  no,
  date = '2026.12.28 12:00',
  title = '昼',
  name = 'もも',
  gender = '(女性)',
  body = '<p>伺います</p>\n',
}: FakePost) => `
  <div class="jet-listing-grid__item jet-listing-dynamic-post-${no}" data-post-id="${no}"><style>.elementor-545{}</style>
    ${field('5f7d5d6', title)}${field('8917014', date)}
    <h2 class="elementor-heading-title">投稿者: </h2>${field('6e03b9e', name)}${field('7faab5a', gender)}${field('5a8a0d8', body)}
  </div>`;

/** 実際の掲示板と同じ形の、イベントのポップアップを作る。 */
export const popupHtml = (
  posts: FakePost[],
  { no = 2116, date = '2026年12月28日(月)' } = {},
) => `<style>#jet-popup-334{}</style>
  <div class="elementor elementor-334">${field('e1fecb8', date)}<p>お知らせ</p>
    <div class="jet-listing-grid jet-listing"><div class="${posts.length ? '' : 'jet-listing-not-found '}jet-listing-grid__items" data-queried-id="${no}|WP_Post">${
      posts.map(postHtml).join('') || 'まだコメントはありません'
    }</div></div></div>`;
