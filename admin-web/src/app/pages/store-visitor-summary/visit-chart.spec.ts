import { describe, expect, it } from 'vitest';
import { dateCategory, visitBarOptions } from './visit-chart';

describe('dateCategory', () => {
  it('曜日を下の行に添え、土日だけ色を付ける', () => {
    expect(dateCategory('2026-12-18')).toEqual({ name: '12/18\n(金)', color: undefined });
    expect(dateCategory('2026-12-19')).toEqual({ name: '12/19\n(土)', color: '#2563a8' });
    expect(dateCategory('2026-12-20')).toEqual({ name: '12/20\n(日)', color: '#b4233f' });
  });
});

describe('visitBarOptions', () => {
  const legend = (unknownGenderCount: number) =>
    visitBarOptions([
      { category: { name: 'A' }, counts: { maleCount: 0, femaleCount: 0, unknownGenderCount: 0 } },
      { category: { name: 'B' }, counts: { maleCount: 1, femaleCount: 0, unknownGenderCount } },
    ])['legend'];

  it('男性と女性は常に、不明は1人以上いるときだけ含める', () => {
    expect(legend(0)).toMatchObject({ data: ['男性', '女性'] });
    expect(legend(1)).toMatchObject({ data: ['男性', '女性', '不明'] });
  });
});
