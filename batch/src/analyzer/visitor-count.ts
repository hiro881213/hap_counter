import type { BbsPost } from '../model/bbs-post.ts';
import type { VisitorCount } from '../model/visitor-count.ts';
import { readAuthorType } from './author-gender.ts';

/** count が null の場合は、ルールで読めなかった理由を reason に入れる。 */
export type VisitorCountResult = { count: VisitorCount } | { count: null; reason: string };

/**
 * 来店の予告ではない可能性がある投稿は、数えずに要確認とする。
 * 掲示板の投稿のほとんどは来店の予告で、手動での登録でも「これから」「鍋食べたい」のような投稿まで来店1人とされ、
 * 削除されたのは取消と別の日の来店だけだった。そのため、来店の言葉がないだけでは要確認にしない。
 */
const reviewRules: ReadonlyArray<[reason: string, pattern: RegExp]> = [
  [
    '取消・不参加の可能性',
    // 「昼行けなかったので今から」「仕事帰りに」は、来店の予告として数える。
    /(?:[行い]け|[行い]か|伺え|伺わ|うかがえ|うかがわ|寄れ|寄ら)(?:な(?:[いくさ]|か(?!ったので(?!す)))|ま?せん|ず)|[行い]けそう(?:に|も|にも)?(?:な[いくさ]|ありません)|[来こ]ら?れ(?:な[いくか]|ま?せん)|キャンセル|リスケ|中止|延期|無理|残念|やめ(?:る|ます|て|と)|帰(?:り(?:ま|た|です)|[るっろ])|たら(?:よ|良)かった/,
  ],
  ['来店が未定', /迷[いうっ]|悩[みむん]|未定/],
  [
    '別の日の来店の可能性',
    /明日|明後日|あさって|明晩|昨日|昨夜|先日|後日|先週|来週|今週|毎週|週末|来月|月末|年始|来年(?!も)|次回|今度|改め(?:て|ます)|また[行い][くきこ]|[月火水木金土日]曜|土日|\d+日(?!ぶり)|\d+\/\d+|(?<!(?:今年|本年|年内|\d年).{0,12})ありがとうござい?ました|楽しかった(?!ので)/,
  ],
];
const question = /\?|(?:です|ます|ません)か(?![らな])|でしょうか|誰か|何[人名]|募集/;
const apology = /ごめん|すみません|すいません|申し訳/;
/** 店内の様子の報告。 */
const report = /(?:混|こ)んで|空いて|すいて|い(?:ま|て)せん|少なめ|暇そう/;
/** 投稿者自身の来店の記載。「誰か来ますか」「女性いますか」のような、ほかの人の話には当てはめない。 */
const visiting =
  /[行い逝イ][きキ](?!たくな)|[行い逝イ][くク](?!ら|つ)|[行い]こ|[行い]け(?:たら|れば|そう|る)|行って(?:み|も)|伺|うかが|寄り|寄る|寄ら|寄れ|寄せていただ|顔(?:を)?(?:出|だ)|向か|むか|来店|入店|[来き]ました|到着|参加|邪魔|じゃま|遊び|あそび|戻り|納め/;
/** 来店の言葉がない投稿を、来店の予告とみなす長さ。これより長い投稿は、日記や宣伝の可能性がある。 */
const noticeLength = 60;

const couple = /カップルで(?!は|も)/;
const partner = /彼女|彼氏|旦那|嫁|妻|夫婦|主人|カップル|ペア|相方|パートナー|と一緒|一緒(?!に(?:楽し|盛り上))/;
const companion =
  /友達|友人|友だち|ともだち|連れ|つれ|ツレ|同伴|(?:みんな|皆)で(?:[行い][きくこ]|伺|うかが|来)|たち|(?<=[友人君子私俺僕性])達|同僚|先輩|後輩|知人|知り合い|仲間|グループ|複数/;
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

/**
 * 投稿者名が「A&B」「A、B、C」のような連名なら人数を返す。「D&G」のような短い名前は、
 * カップルの投稿か、本文に同じ人数の記載がある場合だけ連名とみなし、それ以外は判断できないため undefined とする。
 */
function countNames(authorName: string, isCouple: boolean, others: readonly number[]): number | undefined {
  const names = authorName
    .normalize('NFKC')
    .split(/[&、]/)
    .filter(name => name.trim());
  if (names.length === 1) return 1;
  if (names.length === 2 && (isCouple || (others.length === 1 && others[0] === 2))) return 2;
  return names.every(name => [...name.trim()].length >= 2) ? names.length : undefined;
}

/** 「男2人」のような男女別の人数と、それ以外の「2人」「3組」などの人数（不明なら NaN）を読み取る。 */
function readCounts(text: string) {
  const byGender: VisitorCount = { male: 0, female: 0, unknown: 0 };
  let joinsOthers = false;
  let includesAuthor = false;
  const rest = text.replace(
    genderCount,
    (match, gender: string, digits: string, joined: string | undefined, offset: number) => {
      byGender[gender === '男' ? 'male' : 'female'] += Number(digits);
      const after = text.slice(offset + match.length);
      // 「女性一人で行きます」は、投稿者自身を含む人数とみなす。
      includesAuthor ||= /^[人名]?\s*で/.test(after);
      // 「女性2人と行きます」は、投稿者自身を含むか判断できない。
      joinsOthers ||= joined !== undefined && !/^\s*[男女]/.test(after);
      return '';
    },
  );
  const others = Array.from(rest.matchAll(otherCount), ([match, digits]) =>
    digits && !match.endsWith('組') ? Number(digits) : NaN,
  );
  return { byGender, joinsOthers, includesAuthor, others };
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
  if (!text.trim()) return review('来店の記載なし');
  const matched = reviewRules.find(([, pattern]) => pattern.test(text));
  if (matched) return review(matched[0]);
  if (!visiting.test(text)) {
    if (question.test(text)) return review('質問');
    if (apology.test(text)) return review('取消・不参加の可能性');
    if (report.test(text) || [...text.trim()].length > noticeLength) return review('来店の記載なし');
  }

  // 「カップルで行きます」は、区分が男性や女性でもカップルの来店とみなす。
  const isCouple = authorType === 'CAPPLE' || couple.test(text);
  if (companion.test(text) || (!isCouple && partner.test(text))) return review('同伴者の可能性');

  const { byGender, joinsOthers, includesAuthor, others } = readCounts(text);
  if (byGender.male || byGender.female) {
    const matchesAuthor =
      authorType === 'OTHER'
        ? includesAuthor
        : (authorType !== 'WOMAN' || byGender.female > 0) &&
          (authorType !== 'MAN' || byGender.male > 0) &&
          (!isCouple || (byGender.male > 0 && byGender.female > 0));
    return matchesAuthor && !joinsOthers && !others.length ? { count: byGender } : review('人数の内訳が不明');
  }

  const names = countNames(authorName, isCouple, others);
  if (names === undefined || (isCouple && names > 2)) return review('投稿者名の人数が不明');
  // 「2人で行きます」「2名行きます」は、カップルの記載がないため、投稿者と同じ区分の2人とみなす。
  const pair = names === 1 && /(?<!男女\s*)2\s*[人名](?:で|\s*[行い][きく]|\s*伺)/.test(text);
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
