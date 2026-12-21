import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentPostDate } from './post-date';

describe('currentPostDate', () => {
  afterEach(() => vi.useRealTimers());

  it.each([
    ['2026-12-21T04:59:59+09:00', new Date(2026, 11, 20)],
    ['2026-12-21T05:00:00+09:00', new Date(2026, 11, 21)],
  ])('switches the post date at 5:00 Japan time (%s)', (now, expected) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(now));
    expect(currentPostDate()).toEqual(expected);
  });
});
