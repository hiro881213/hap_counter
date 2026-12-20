import { describe, expect, it } from 'vitest';
import { assignAvatarTones, avatarToneCount, storeInitial } from './store-avatar';

describe('storeInitial', () => {
  it.each([
    [{ name: 'くろねこ', identifier: 'kuroneko' }, 'K'],
    [{ name: 'RED DRAGON', identifier: '_red_dragon' }, 'R'],
    [{ name: 'ESZ', identifier: '2nd_esz' }, '2'],
    [{ name: 'dears', identifier: null }, 'D'],
    [{ name: '  しろねこ', identifier: 'しろねこ' }, 'し'],
    [{ name: ' ', identifier: '' }, '?'],
  ])('%o は %s を表示する', (store, initial) => {
    expect(storeInitial({ id: 'a', ...store })).toBe(initial);
  });
});

describe('assignAvatarTones', () => {
  const stores = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      id: `id-${index}`,
      name: `店舗${index}`,
      identifier: `STORE_${index}`,
    }));

  it('色の数までの店舗には、すべて違う色を割り当てる', () => {
    const tones = assignAvatarTones(stores(avatarToneCount));
    expect(new Set(tones.values()).size).toBe(avatarToneCount);
    for (const tone of tones.values()) {
      expect(tone).toBeGreaterThanOrEqual(0);
      expect(tone).toBeLessThan(avatarToneCount);
    }
  });

  it('色の数を超えたら、どの色も同じ回数ずつ使う', () => {
    const tones = assignAvatarTones(stores(avatarToneCount * 2));
    const counts = new Map<number, number>();
    for (const tone of tones.values()) counts.set(tone, (counts.get(tone) ?? 0) + 1);
    expect([...counts.values()]).toEqual(Array(avatarToneCount).fill(2));
  });

  it('並び順が変わっても、同じ店舗には同じ色を割り当てる', () => {
    const list = stores(5);
    expect(assignAvatarTones([...list].reverse())).toEqual(assignAvatarTones(list));
  });
});
