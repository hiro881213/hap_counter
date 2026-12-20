import { describe, expect, it } from 'vitest';
import { compareRomajiReading, romajiToKana } from './romaji-kana';

describe('romaji kana', () => {
  it('converts romaji identifiers to hiragana', () => {
    expect(romajiToKana('UMEDA')).toBe('うめだ');
    expect(romajiToKana('KYOHASHI')).toBe('きょはし');
    expect(romajiToKana('SHINSAIBASHI')).toBe('しんさいばし');
    expect(romajiToKana('Shinjuku')).toBe('しんじゅく');
    expect(romajiToKana('ROPPONGI')).toBe('ろっぽんぎ');
    expect(romajiToKana('TSURUHASHI')).toBe('つるはし');
    expect(romajiToKana('KONNA')).toBe('こんな');
    expect(romajiToKana('SANNOMIYA')).toBe('さんのみや');
    expect(romajiToKana('TENNOJI')).toBe('てんのじ');
    expect(romajiToKana('SHIN_OSAKA')).toBe('しん_おさか');
  });

  it('converts ch, sh and j followed by ya, yu or yo sounds', () => {
    expect(romajiToKana('KABUKICHO')).toBe('かぶきちょ');
    expect(romajiToKana('CHAYAMACHI')).toBe('ちゃやまち');
    expect(romajiToKana('SENRICHUO')).toBe('せんりちゅお');
    expect(romajiToKana('KYUSHU')).toBe('きゅしゅ');
    expect(romajiToKana('JUSO')).toBe('じゅそ');
  });

  it('orders identifiers by their reading instead of the alphabet', () => {
    expect(['SHINSAIBASHI', 'KYOHASHI', 'UMEDA'].sort(compareRomajiReading)).toEqual([
      'UMEDA',
      'KYOHASHI',
      'SHINSAIBASHI',
    ]);
    expect(['UENO', 'SHINJUKU', 'ROPPONGI'].sort(compareRomajiReading)).toEqual(['UENO', 'SHINJUKU', 'ROPPONGI']);
    expect(['TENMA', 'CHAYAMACHI', 'SHINSAIBASHI'].sort(compareRomajiReading)).toEqual([
      'SHINSAIBASHI',
      'CHAYAMACHI',
      'TENMA',
    ]);
  });
});
