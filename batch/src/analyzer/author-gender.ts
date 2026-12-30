import type { BbsPost } from '../model/bbs-post.ts';

type AuthorType = BbsPost['authorType'];

const toNames = (names: string) => names.trim().split(/\s+/);

/**
 * 性別がほぼ決まる下の名前（ひらがな）。手動で登録された性別と、掲示板に性別の欄がある店舗の投稿者で確かめている。
 * 「あき」「なお」「れい」「まき」「ゆう」のように男女どちらの投稿者もいる名前は入れない。
 */
const maleNames = new Set(
  toNames(`
  あきひこ あきひろ あきら いちろう いっせい かい かずお かずき かずひろ かずま かずや
  かつや きょうすけ きょうへい けい けいすけ けいた けん けんいち けんじ けんすけ けんた
  けんたろう けんと げん こうき こうじ こうすけ こうせい こうた こうだい こうへい ごう
  さとし さとる しげる しゅう しゅうじ しゅうへい しゅん しゅんすけ しゅんぺい しょう
  しょうご しょうた しょうへい しんいち しんご しんじ しんた しんや じゅんいち じゅんぺい
  じょう じろう すぐる せいじ せいや そうすけ そうた たいき たいすけ たいち たかし たかひろ
  たかや たくま たくや たけし たける たけお ただし たつや だい だいき だいすけ だいち
  つよし つとむ てつや てつ てるお とおる としお としき としひろ としや ともき ともひろ
  ともや なおき なおと なおや のぶ のりお はやと はると ひでき ひでと ひろき ひろし ひろと
  ひろゆき ふみや まこと まさ まさき まさし まさと まさひろ まさや まさる みつる みのる
  もとき やすし やまと ゆうき ゆうじ ゆうすけ ゆうた ゆうたろう ゆうと ゆうや ゆきお よしお
  よしき よしひろ よしや りき りく りゅう りゅうじ りゅうた りょう りょうじ りょうすけ
  りょうた りょうへい わたる
`),
);
const femaleNames = new Set(
  toNames(`
  あいか あいり あおい あかね あかり あけみ あさみ あすか あや あやか あやこ あやな あやね
  あやの あやみ ありさ あんな あんり いずみ えみ えみり えり えりか えりな かおり かおる
  かな かなえ かなこ かほ かれん かんな きょうこ くみ くみこ けいこ ここな ことね さえ
  さおり さき さくら さちこ さとみ さやか さや さゆり さら しおり しほ すず すみれ ちえ
  ちか ちさと ちなつ ちはる ちひろ ともか ともこ ともみ なおこ なおみ なつき なつみ なな
  ななこ ななみ のぞみ はな はるか はるな ひかり ひとみ ひな ひなこ ひまり ひろこ ひろみ
  ふみか ほのか まい まいか まいこ まお まこ まちこ まどか まな まなみ まほ まみ まゆ
  まゆみ まり まりあ まりな まりえ みお みか みき みく みさ みさき みさと みずき みどり
  みな みなみ みほ みゆ みゆき みゆう みれい みわ めい めぐ めぐみ もえ もえか もも
  ももか ももこ やよい ゆい ゆいか ゆうか ゆうこ ゆか ゆかり ゆき ゆきこ ゆきな ゆな ゆみ
  ゆみこ ゆめ ゆり ゆりか ゆりな よしみ りえ りか りこ りさ りな りの りほ りん るな
  れいこ れいな れな わかな
`),
);

const toHiragana = (text: string) => text.replace(/[ァ-ヶ]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60));

/** 掲示板で区分が分からない投稿者の区分を、投稿者名の「(男性)」「♂」などの記載、なければ下の名前から読み取る。 */
export function readAuthorType({ authorName, authorType }: Pick<BbsPost, 'authorName' | 'authorType'>): AuthorType {
  if (authorType !== 'OTHER') return authorType;
  const name = authorName.normalize('NFKC').trim();
  if (/\(カップル\)/.test(name)) return 'CAPPLE';
  const man = /♂|\(男性?\)|^男性?$/.test(name);
  const woman = /♀|\(女性?\)|^女性?$/.test(name);
  if (man && woman) return 'CAPPLE';
  if (man) return 'MAN';
  if (woman) return 'WOMAN';

  // 絵文字や敬称を除いた全体が名前と一致する場合だけ読む。「ゆか&けん」のような連名は一致しない。
  const givenName = toHiragana(name)
    .replace(/[^\p{L}\p{N}ー&、]/gu, '')
    .replace(/(?:さん|くん|ちゃん|君|です)$/, '');
  if (maleNames.has(givenName)) return 'MAN';
  return femaleNames.has(givenName) ? 'WOMAN' : 'OTHER';
}
