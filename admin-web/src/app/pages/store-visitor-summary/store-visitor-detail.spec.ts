import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { AutoAnimateDirective } from '../../shared/auto-animate';
import { StoreVisitorDetailComponent } from './store-visitor-detail';
import { dailyVisitors, type StoreVisitor, visitDateLabels, visitorOverview } from './store-visitors';

const visitors: readonly StoreVisitor[] = [
  { authorName: 'ＡＢＣ', authorType: 'MAN', visitDates: ['2026-12-22'] },
  { authorName: 'アイリ', authorType: 'WOMAN', visitDates: ['2026-12-21', '2026-12-18'] },
  { authorName: 'あいり', authorType: 'MAN', visitDates: ['2026-12-20'] },
  { authorName: 'ペア', authorType: 'CAPPLE', visitDates: ['2026-12-19', '2026-12-18', '2026-12-17'] },
  { authorName: 'たろう', authorType: 'MAN', visitDates: ['2026-12-18'] },
];

function setup(items = visitors) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'store-a' })) } },
    ],
  });
  const fixture = TestBed.createComponent(StoreVisitorDetailComponent);
  const http = TestBed.inject(HttpTestingController);
  http.expectOne('/api/admin/happing-bars').flush([{ id: 'store-a', name: '店舗A' }]);
  http.expectOne('/api/admin/happing-bars/store-a/visitors').flush(items);
  fixture.detectChanges();
  const page: HTMLElement = fixture.nativeElement;
  return {
    fixture,
    page,
    names: () => Array.from(page.querySelectorAll('.visitor-name'), name => name.textContent?.trim()),
    count: () => page.querySelector('.visitor-count')?.textContent?.trim(),
    search: (keyword: string) => {
      const input = page.querySelector<HTMLInputElement>('.visitor-search input')!;
      input.value = keyword;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    },
    press: (label: string) => {
      const button = Array.from(page.querySelectorAll<HTMLButtonElement>('.visitor-list button, .view-toggle button'))
        .find(item => item.textContent?.trim() === label)!;
      button.click();
      fixture.detectChanges();
    },
  };
}

describe('StoreVisitorDetailComponent', () => {
  it('一覧の上に来店者全員の概要を表示する', () => {
    const { page } = setup();
    const tiles = Array.from(page.querySelectorAll('.overview-tile'), tile =>
      Array.from(tile.children, item => item.textContent?.trim()).filter(Boolean),
    );
    expect(tiles).toEqual([
      ['来店者数', '5人', '来店履歴に登録済み'],
      ['2日以上来店した人', '2人', '来店者の40%'],
      ['最新の来店日', '12/22(火)', '2026/12/17からの記録'],
      ['男女比', '男性 75%女性 25%', 'ほか1人を除く'],
    ]);
  });

  it('来店者がいる種類だけを人数付きで選べるようにし、絞り込んでも概要は全員のままにする', () => {
    const { page, press } = setup();
    const total = () => page.querySelector('.overview-total .overview-value')?.textContent;
    const types = Array.from(page.querySelectorAll('.visitor-types button'), button => button.textContent?.trim());
    expect(types).toEqual(['すべて', '男性 3', '女性 1', 'カップル 1']);
    press('女性 1');
    expect(total()).toBe('5人');
  });

  it('一覧とグラフを切り替え、来店者がいなければ切り替えとグラフを出さない', () => {
    const { page, press } = setup();
    const shown = () => page.querySelector('.visitor-layout')?.getAttribute('data-view');
    expect(page.querySelector('.visitor-chart app-chart')).not.toBeNull();
    expect(shown()).toBe('LIST');
    press('グラフ');
    expect(shown()).toBe('CHART');
    press('一覧');
    expect(shown()).toBe('LIST');

    TestBed.resetTestingModule();
    const empty = setup([]).page;
    expect(empty.querySelector('.view-toggle')).toBeNull();
    expect(empty.querySelector('.visitor-chart')).toBeNull();
  });

  it('2日以上来店した人の来店日数だけを目立たせる', () => {
    const { page } = setup();
    const repeaters = Array.from(page.querySelectorAll('.visitor-repeater'), cell => cell.textContent?.trim());
    expect(repeaters).toEqual(['2日', '3日']);
  });

  it('文字の種類を区別せずに名前で探し、種類での絞り込みと組み合わせる', () => {
    const { names, count, search, press } = setup();
    search('あいり');
    expect(names()).toEqual(['アイリ', 'あいり']);
    expect(count()).toBe('2 / 5人');

    press('女性 1');
    expect(names()).toEqual(['アイリ']);

    press('すべて');
    search('abc');
    expect(names()).toEqual(['ＡＢＣ']);
  });

  it('数百人の行を一度に動かすと検索の入力が止まるため、一覧の行はアニメーションさせない', () => {
    const { fixture } = setup();
    expect(fixture.debugElement.query(By.css('.visitor-scroll tbody'))).not.toBeNull();
    expect(fixture.debugElement.query(By.directive(AutoAnimateDirective))).toBeNull();
  });

  it('条件に合う来店者がいないときに知らせ、条件をクリアすると全員に戻す', () => {
    const { page, names, count, search, press } = setup();
    press('カップル 1');
    search('いない');
    expect(page.querySelector('.visitor-list table')).toBeNull();
    expect(page.querySelector('.visitor-list [role="status"]')?.textContent).toBe('条件に合う来店者がいません。');

    press('条件をクリア');
    expect(names()).toHaveLength(5);
    expect(count()).toBe('5人');
    expect(page.querySelector<HTMLInputElement>('.visitor-search input')?.value).toBe('');
  });

  it('一覧だけをスクロールさせ、絞り込みを変えると先頭に戻す', () => {
    const { page, press } = setup();
    const scroller = page.querySelector<HTMLElement>('.visitor-scroll')!;
    expect(scroller.querySelector('table')).not.toBeNull();
    expect(scroller.querySelector('.visitor-filter')).toBeNull();
    scroller.scrollTop = 100;
    press('男性 3');
    expect(scroller.scrollTop).toBe(0);
  });

  it('来店日数順では日数が同じ来店者を新しい順のまま並べ、新しい順に戻せる', () => {
    const { names, press } = setup();
    press('来店日数順');
    expect(names()).toEqual(['ペア', 'アイリ', 'ＡＢＣ', 'あいり', 'たろう']);
    press('新しい順');
    expect(names()).toEqual(visitors.map(visitor => visitor.authorName));
  });
});

describe('store-visitors', () => {
  it('年は先頭の日付と、年が変わった日付にだけ付ける', () => {
    expect(visitDateLabels(['2027-01-02', '2027-01-01', '2026-12-31', '2026-12-30']).map(({ format }) => format)).toEqual([
      'yyyy/MM/dd',
      'MM/dd',
      'yyyy/MM/dd',
      'MM/dd',
    ]);
  });

  it('来店者がいないときは概要を出さず、男女がいないときは男女比を出さない', () => {
    expect(visitorOverview([])).toBeNull();
    expect(visitorOverview([visitors[3]])?.maleRatio).toBeNull();
  });
});

describe('dailyVisitors', () => {
  it('来店者がいない日も0人として並べ、来店者がいる種類だけを返す', () => {
    expect(
      dailyVisitors(
        [
          { authorName: 'A', authorType: 'MAN', visitDates: ['2027-01-01', '2026-12-30'] },
          { authorName: 'B', authorType: 'CAPPLE', visitDates: ['2027-01-01'] },
        ],
        14,
      ),
    ).toEqual({
      dates: ['2026-12-30', '2026-12-31', '2027-01-01'],
      series: [
        { type: 'MAN', values: [1, 0, 1] },
        { type: 'CAPPLE', values: [0, 0, 1] },
      ],
    });
  });

  it('直近の指定した日数だけを返し、来店者がいないときは空にする', () => {
    expect(dailyVisitors(visitors, 2).dates).toEqual(['2026-12-21', '2026-12-22']);
    expect(dailyVisitors([], 14)).toEqual({ dates: [], series: [] });
  });
});
