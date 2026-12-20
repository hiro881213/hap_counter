import { toHiragana } from 'wanakana';

// 場所マスタには読みの項目がないため、ローマ字の識別子をひらがなにして五十音順の並び替えに使う。

/** ローマ字をひらがなにする。ローマ字として読めない文字はそのまま残す。 */
export function romajiToKana(text: string): string {
  return toHiragana(text.toLowerCase());
}

const japaneseCollator = new Intl.Collator('ja');

/** ローマ字の識別子を五十音順に比べる。 */
export function compareRomajiReading(a: string, b: string): number {
  return japaneseCollator.compare(romajiToKana(a), romajiToKana(b));
}
