import type { BbsPost } from '../model/bbs-post.ts';
import type { VisitorCount } from '../model/visitor-count.ts';

/** count が null の場合は、ルールで読めなかった理由を reason に入れる。 */
export type VisitorCountResult = { count: VisitorCount } | { count: null; reason: string };

/** 人数や来店日を誤って登録しないよう、当てはまる投稿は数えずに要確認とする。 */
const reviewRules: ReadonlyArray<[reason: string, pattern: RegExp]> = [
  [
    '取消・不参加の可能性',
    /(?:[行い]け|[行い]か|伺え|伺わ|うかがえ|うかがわ|寄れ|寄ら)(?:な[いくかさ]|ま?せん|ず)|[行い]けそう(?:に|も|にも)?(?:な[いくさ]|ありません)|キャンセル|中止|延期|無理|残念|やめ(?:る|ます|て|と)|帰[りるっろ]|たら(?:よ|良)かった/,
  ],
  // 「行けたら行きます」「行くかも」「行こうかな」は来店の予告として数え、行くかどうかを迷っている投稿だけを要確認とする。
  ['来店が未定', /迷[いうっ]|悩[みむん]|未定|[行い]きたい/],
  [
    '別の日の来店の可能性',
    /明日|明後日|あさって|明晩|昨日|昨夜|先日|先週|来週|今週|毎週|週末|来月|月末|年末(?!の(?:ご?挨拶|慌ただし))|年始|来年(?!も)|次回|今度|また[行い][くきこ]|[月火水木金土日]曜|土日|\d+日|\d+\/\d+|(?<!今年.{0,12})ありがとうござい?ました|楽しかった/,
  ],
  ['質問', /\?|(?:です|ます|ません)か(?![らな])|でしょうか|誰か|何[人名]|募集/],
];
const partner = /彼女|彼氏|旦那|嫁|妻|夫婦|主人|カップル|ペア|相方|パートナー|と一緒|一緒(?!に(?:楽し|盛り上))/;
const companion =
  /友達|友人|友だち|ともだち|連れ|つれ|ツレ|同伴|みんな|皆(?!様|さ)|たち|達|同僚|先輩|後輩|知人|知り合い|仲間|グループ|複数/;
// 「思います」「空いてます」「探しています」などは、来店の記載として扱わない。
const visiting =
  /[行い逝]き|[行い逝]く|[行い]こう|[行い]けたら|[行い]けそう|[行い]かせて|行ってみま|伺|うかが|寄り|寄る|寄ら|より?ます|寄せていただ|顔出|顔を出|向か|むか|来店|入店|来ました|来ます|来て|きました|着き|到着|(?<![てで思言違])います|(?<![聞空書着])いてます|(?<![てで])いる|残り|遊[びぶ]|あそ[びぶ]|参加|継続|邪魔|じゃま|戻|もど|[初始]めて|はじめて|しゃべり|のんびり|よろしく|宜しく/;
// 「納めます」「年内ラスト」のように、今年最後の来店だけを書いた短い投稿も、来店の予告とみなす。
const lastVisit = /納(?![得豆品])|(?:今年|年内)\s*(?:最後|さいご|ラスト)/;
const lastVisitLength = 40;
// 「19時ごろ」「もしかしたら夜」のように、来る時間のほかに何も書かれていない投稿も、来店の予告とみなす。
// 「夜は暇そう」「朝から雨ですね」のような話題を数えないよう、ほかの言葉があれば当てはめない。
const visitTime = String.raw`\d{1,2}(?:時(?:\d{1,2}分|半)?|:\d{2})|朝|昼|夕方|夜`;
const timeFiller = String.raw`無題|今日|本日|もしかしたら|たぶん|多分|の部|頃|ころ|ごろ|くらい|ぐらい|過ぎ|すぎ|から|まで|予定|です|初|遅め?|[おにのは]|[^\p{L}\p{N}]`;
const onlyVisitTime = new RegExp(`^(?:${timeFiller})*(?:${visitTime})(?:${visitTime}|${timeFiller})*$`, 'u');
const genderCount =
  /(?<![男女])(男|女)(?:性|の子|子)?\s*(\d{1,2})(?:\s*(?:人|名)|(?![\d時:歳才代部分日月回番cmk.]))(と)?/gi;
const otherCount = /(\d+)\s*(?:人|名|組)|[数十百]\s*[人名]/g;

const kanjiDigits = '一二三四五六七八九';
const kanjiCount = new RegExp(`[${kanjiDigits}](?=\\s*(?:人|名|組))`, 'g');

/** 来店の記載があるか。 */
const mentionsVisit = (text: string) =>
  visiting.test(text) ||
  onlyVisitTime.test(text) ||
  (lastVisit.test(text) && [...text.trim()].length <= lastVisitLength);

/** 掲示板で区分が分からない場合は、投稿者名に書かれた「(男性)」や「♂」から読み取る。 */
function readAuthorType({ authorName, authorType }: Pick<BbsPost, 'authorName' | 'authorType'>): BbsPost['authorType'] {
  if (authorType !== 'OTHER') return authorType;
  const name = authorName.normalize('NFKC');
  const man = /♂|\(男性?\)/.test(name);
  const woman = /♀|\(女性?\)/.test(name);
  if (man && woman) return 'CAPPLE';
  if (man) return 'MAN';
  return woman ? 'WOMAN' : 'OTHER';
}

function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/ひとり/g, '1人')
    .replace(/ふたり/g, '2人')
    .replace(kanjiCount, digit => String(kanjiDigits.indexOf(digit) + 1));
}

/**
 * 投稿者名が「A&B」のような連名なら人数を返す。「D&G」のような短い名前は、
 * カップルの投稿か、本文に同じ人数の記載がある場合だけ連名とみなし、それ以外は判断できないため undefined とする。
 */
function countNames(authorName: string, isCouple: boolean, others: readonly number[]): number | undefined {
  const names = authorName.normalize('NFKC').split('&');
  if (names.length === 1) return 1;
  if (names.length === 2 && (isCouple || (others.length === 1 && others[0] === 2))) return 2;
  return names.every(name => [...name.trim()].length >= 2) ? names.length : undefined;
}

/** 「男2人」のような男女別の人数と、それ以外の「2人」「3組」などの人数（不明なら NaN）を読み取る。 */
function readCounts(text: string) {
  const byGender: VisitorCount = { male: 0, female: 0, unknown: 0 };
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
  authorType: postedType,
  title,
  content,
}: Pick<BbsPost, 'authorName' | 'authorType' | 'title' | 'content'>): VisitorCountResult {
  const authorType = readAuthorType({ authorName, authorType: postedType });
  const text = normalize(`${title}\n${content}`);
  const matched = reviewRules.find(([, pattern]) => pattern.test(text));
  if (matched) return review(matched[0]);

  const isCouple = authorType === 'CAPPLE';
  if (companion.test(text) || (!isCouple && partner.test(text))) return review('同伴者の可能性');
  if (!mentionsVisit(text)) return review('来店の記載なし');

  const { byGender, joinsOthers, others } = readCounts(text);
  if (byGender.male || byGender.female) {
    const includesAuthor =
      (authorType !== 'WOMAN' || byGender.female > 0) &&
      (authorType !== 'MAN' || byGender.male > 0) &&
      (!isCouple || (byGender.male > 0 && byGender.female > 0)) &&
      authorType !== 'OTHER';
    return includesAuthor && !joinsOthers && !others.length ? { count: byGender } : review('人数の内訳が不明');
  }

  const names = countNames(authorName, isCouple, others);
  if (names === undefined || (isCouple && names > 2)) return review('投稿者名の人数が不明');
  // 区分が男性か女性の「2人で行きます」は、カップルの区分を選んでいないため同性の2人とみなす。
  const pair = (authorType === 'MAN' || authorType === 'WOMAN') && names === 1 && /(?<!男女\s*)2\s*[人名]で/.test(text);
  const total = isCouple || pair ? 2 : names;
  if (others.some(count => count !== total)) return review('人数の内訳が不明');
  if (isCouple) return { count: { male: 1, female: 1, unknown: 0 } };
  return {
    count: {
      male: authorType === 'MAN' ? total : 0,
      female: authorType === 'WOMAN' ? total : 0,
      unknown: authorType === 'OTHER' ? total : 0,
    },
  };
}
