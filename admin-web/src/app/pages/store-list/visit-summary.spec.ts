import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { VisitSummaryComponent, type VisitSummary } from './visit-summary';

describe('VisitSummaryComponent', () => {
  const visitDate = '2026-12-16';

  function render(summary: VisitSummary | null) {
    const fixture = TestBed.createComponent(VisitSummaryComponent);
    fixture.componentRef.setInput('summary', summary);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    const texts = (selector: string) => Array.from(page.querySelectorAll(selector), el => el.textContent?.trim());
    return { page, texts };
  }

  it('合計と内訳を、項目ごとに区別して表示する', () => {
    const { page, texts } = render({
      visitDate,
      counts: { visitDate, maleCount: 3, femaleCount: 5, unknownGenderCount: 1 },
    });
    expect(texts('time')).toEqual(['2026/12/16']);
    expect(texts('dt')).toEqual(['合計', '男性', '女性', '不明']);
    expect(texts('dd')).toEqual(['9人', '3人', '5人', '1人']);
    expect(Array.from(page.querySelectorAll('dl > div'), el => el.getAttribute('data-group'))).toEqual([
      'total',
      'maleCount',
      'femaleCount',
      'unknownGenderCount',
    ]);
  });

  it('来店者がいない日は0人、初回の取得中は「-」を表示する', () => {
    const none = render({ visitDate, counts: { visitDate, maleCount: 0, femaleCount: 0, unknownGenderCount: 0 } });
    expect(none.texts('dd')).toEqual(['0人', '0人', '0人', '0人']);
    const pending = render(null);
    expect(pending.texts('dd')).toEqual(['-人', '-人', '-人', '-人']);
    expect(pending.page.querySelector('time')).toBeNull();
  });

  it('来店者がいるときだけ、男女の割合のグラフを表示する', () => {
    const chart = (counts: { maleCount: number; femaleCount: number; unknownGenderCount: number }) =>
      render({ visitDate, counts: { visitDate, ...counts } }).page.querySelector('app-chart');
    expect(chart({ maleCount: 0, femaleCount: 0, unknownGenderCount: 1 })).not.toBeNull();
    expect(chart({ maleCount: 0, femaleCount: 0, unknownGenderCount: 0 })).toBeNull();
    expect(render(null).page.querySelector('app-chart')).toBeNull();
  });

  it('集計できなかった場合は人数を出さずに知らせる', () => {
    const { page, texts } = render({ visitDate, counts: null });
    expect(texts('[role="alert"]')[0]).toContain('来店者を集計できませんでした');
    expect(page.querySelector('dl')).toBeNull();
  });
});
