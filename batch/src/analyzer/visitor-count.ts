import type { BbsPost } from '../model/bbs-post.ts';
import type { VisitorCount } from '../model/visitor-count.ts';

/** count が null の場合は、ルールで読めなかった理由を reason に入れる。 */
export type VisitorCountResult = { count: VisitorCount } | { count: null; reason: string };

/** 人数や来店日を誤って登録しないよう、当てはまる投稿は数えずに要確認とする。 */
const reviewRules: ReadonlyArray<[reason: string, pattern: RegExp]> = [
  [
    '取消・不参加の可能性',
    /(?:[行い]け|[行い]か|伺え|伺わ|うかがえ|うかがわ|寄れ|寄ら)(?:な[いくかさ]|ま?せん|ず)|キャンセル|中止|延期|無理|残念|やめ(?:る|ます|て|と)|帰[りるっろ]/,
  ],
  [
    '来店が未定',
    /迷[いうっ]|悩[みむん]|未定|[行い]けたら|[行い]こうかな|(?:[行い][くけ]る?|伺う|寄る)かも|[行い]きたい|[行い]けそうなら/,
  ],
  [
    '別の日の来店の可能性',
    /明日|明後日|あさって|明晩|昨日|昨夜|先日|来週|今週|週末|来月|月末|年末|年始|次回|今度|また[行い][くきこ]|[月火水木金土日]曜|\d+日|\d+\/\d+|ありがとうござい?ました|楽しかった/,
  ],
  ['質問', /\?|(?:です|ます|ません)か(?![らな])|でしょうか|誰か|何[人名]|募集/],
];
const partner = /彼女|彼氏|旦那|嫁|妻|夫婦|主人|カップル|ペア|相方|パートナー|一緒/;
const companion =
  /友達|友人|友だち|ともだち|連れ|つれ|ツレ|同伴|みんな|皆(?!様|さ)|たち|達|同僚|先輩|後輩|知人|知り合い|仲間|グループ|複数/;
// 「思います」「空いてます」「探しています」などは、来店の記載として扱わない。
const visiting =
  /[行い]き|[行い]く|[行い]こう|伺|うかが|寄り|寄る|寄ら|より?ます|向か|むか|来店|入店|来ました|来ます|来て|きました|着き|到着|(?<![てで思言違])います|(?<![聞空書着])いてます|(?<![てで])いる|残り|遊[びぶ]|あそ[びぶ]|参加|継続|邪魔|じゃま|戻|もど|[初始]めて|はじめて|しゃべり|のんびり|よろしく|宜しく/;
const genderCount =
  /(?<![男女])(男|女)(?:性|の子|子)?\s*(\d{1,2})(?:\s*(?:人|名)|(?![\d時:歳才代部分日月回番cmk.]))(と)?/gi;
const otherCount = /(\d+)\s*(?:人|名|組)|[数十百]\s*[人名]/g;

const kanjiDigits = '一二三四五六七八九';
const kanjiCount = new RegExp(`[${kanjiDigits}](?=\\s*(?:人|名|組))`, 'g');

function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/ひとり/g, '1人')
    .replace(/ふたり/g, '2人')
    .replace(kanjiCount, digit => String(kanjiDigits.indexOf(digit) + 1));
}

/** 投稿者名が「A&B」のような連名なら人数を返す。「D&G」のような短い名前は判断できないため undefined とする。 */
function countNames(authorName: string): number | undefined {
  const names = authorName.normalize('NFKC').split('&');
  if (names.length === 1) return 1;
  return names.every(name => [...name.trim()].length >= 2) ? names.length : undefined;
}

/** 「男2人」のような男女別の人数と、それ以外の「2人」「3組」などの人数（不明なら NaN）を読み取る。 */
function readCounts(text: string) {
  const byGender: VisitorCount = { male: 0, female: 0 };
  let joinsOthers = false;
  const rest = text.replace(
    genderCount,
    (match, gender: string, digits: string, joined: string | undefined, offset: number) => {
      byGender[gender === '男' ? 'male' : 'female'] += Number(digits);
      // 「女性2人と行きます」は、投稿者自身を含むか判断できない。
      joinsOthers ||= joined !== undefined && !/^\s*[男女]/.test(text.slice(offset + match.length));
      return '';
    },
  );
  const others = Array.from(rest.matchAll(otherCount), ([match, digits]) =>
    digits && !match.endsWith('組') ? Number(digits) : NaN,
  );
  return { byGender, joinsOthers, others };
}

const review = (reason: string): VisitorCountResult => ({ count: null, reason });

/** 投稿者の区分と本文から来店人数を数える。ルールで確実に読めない場合は、その理由を返す。 */
export function countVisitors({
  authorName,
  authorType,
  title,
  content,
}: Pick<BbsPost, 'authorName' | 'authorType' | 'title' | 'content'>): VisitorCountResult {
  const text = normalize(`${title}\n${content}`);
  const matched = reviewRules.find(([, pattern]) => pattern.test(text));
  if (matched) return review(matched[0]);

  const isCouple = authorType === 'CAPPLE';
  if (companion.test(text) || (!isCouple && partner.test(text))) return review('同伴者の可能性');
  if (!visiting.test(text)) return review('来店の記載なし');

  const { byGender, joinsOthers, others } = readCounts(text);
  if (byGender.male || byGender.female) {
    const includesAuthor =
      (authorType !== 'WOMAN' || byGender.female > 0) &&
      (authorType !== 'MAN' || byGender.male > 0) &&
      (!isCouple || (byGender.male > 0 && byGender.female > 0)) &&
      authorType !== 'OTHER';
    return includesAuthor && !joinsOthers && !others.length ? { count: byGender } : review('人数の内訳が不明');
  }

  if (authorType === 'OTHER') return review('投稿者の性別が不明');
  const names = countNames(authorName);
  if (names === undefined || (isCouple && names > 2)) return review('投稿者名の人数が不明');
  const total = isCouple ? 2 : names;
  if (others.some(count => count !== total)) return review('人数の内訳が不明');
  if (isCouple) return { count: { male: 1, female: 1 } };
  return { count: authorType === 'MAN' ? { male: total, female: 0 } : { male: 0, female: total } };
}
