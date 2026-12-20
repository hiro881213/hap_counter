// 場所マスタには読みの項目がないため、ローマ字の識別子をひらがなにして五十音順の並び替えに使う。
const vowels = 'aiueo';
const isVowel = (char: string | undefined) => !!char && vowels.includes(char);

/** 母音の順に並べた行のかなを返す。「・」はその音がないことを表す。 */
function row(consonant: string, kana: string): [string, string][] {
  return [...vowels]
    .map((vowel, index): [string, string] => [consonant + vowel, kana[index]])
    .filter(([, k]) => k !== '・');
}

function youon(consonant: string, base: string): [string, string][] {
  return [
    [`${consonant}ya`, `${base}ゃ`],
    [`${consonant}yu`, `${base}ゅ`],
    [`${consonant}yo`, `${base}ょ`],
  ];
}

const syllables = new Map<string, string>([
  ...row('', 'あいうえお'),
  ...row('k', 'かきくけこ'),
  ...row('g', 'がぎぐげご'),
  ...row('s', 'さしすせそ'),
  ...row('z', 'ざじずぜぞ'),
  ...row('t', 'たちつてと'),
  ...row('d', 'だぢづでど'),
  ...row('n', 'なにぬねの'),
  ...row('h', 'はひふへほ'),
  ...row('b', 'ばびぶべぼ'),
  ...row('p', 'ぱぴぷぺぽ'),
  ...row('m', 'まみむめも'),
  ...row('y', 'や・ゆ・よ'),
  ...row('r', 'らりるれろ'),
  ...row('w', 'わ・・・を'),
  ['shi', 'し'],
  ['chi', 'ち'],
  ['tsu', 'つ'],
  ['fu', 'ふ'],
  ['ji', 'じ'],
  ...youon('k', 'き'),
  ...youon('g', 'ぎ'),
  ...youon('sh', 'し'),
  ...youon('s', 'し'),
  ...youon('j', 'じ'),
  ...youon('z', 'じ'),
  ...youon('ch', 'ち'),
  ...youon('t', 'ち'),
  ...youon('n', 'に'),
  ...youon('h', 'ひ'),
  ...youon('b', 'び'),
  ...youon('p', 'ぴ'),
  ...youon('m', 'み'),
  ...youon('r', 'り'),
  ['ja', 'じゃ'],
  ['ju', 'じゅ'],
  ['jo', 'じょ'],
]);

/** ローマ字をひらがなにする。ローマ字として読めない文字はそのまま残す。 */
export function romajiToKana(text: string): string {
  const source = text.toLowerCase();
  let kana = '';
  let i = 0;
  while (i < source.length) {
    const char = source[i];
    const next = source[i + 1];
    // 子音が重なれば促音、母音・y が続かない n は撥音にする。
    if (char === next && char !== 'n' && /[a-z]/.test(char) && !isVowel(char)) {
      kana += 'っ';
      i += 1;
      continue;
    }
    if (char === 'n' && !isVowel(next) && next !== 'y') {
      kana += 'ん';
      // 「nn」「n'」は1つの撥音として読む。「nna」のように母音が続くときは後ろの n を次の音に使う。
      const after = source[i + 2];
      const joined = next === "'" || (next === 'n' && !isVowel(after) && after !== 'y');
      i += joined ? 2 : 1;
      continue;
    }
    const length = [3, 2, 1].find(size => syllables.has(source.slice(i, i + size)));
    if (length) {
      kana += syllables.get(source.slice(i, i + length));
      i += length;
    } else {
      kana += char;
      i += 1;
    }
  }
  return kana;
}

const japaneseCollator = new Intl.Collator('ja');

/** ローマ字の識別子を五十音順に比べる。 */
export function compareRomajiReading(a: string, b: string): number {
  return japaneseCollator.compare(romajiToKana(a), romajiToKana(b));
}
