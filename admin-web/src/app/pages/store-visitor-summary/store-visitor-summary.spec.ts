import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatButtonToggleGroupHarness } from '@angular/material/button-toggle/testing';
import { MatTooltipHarness } from '@angular/material/tooltip/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { locationsUrl } from '../../shared/location-catalog';
import { district, prefecture, region } from '../../testing/location-fixtures';
import { spyOnToasts } from '../../testing/toast';
import { visitGroups } from '../store-list/post-avatars';
import { happingBarsUrl } from '../store-list/store-record';
import { storeRegionStorageKey } from '../store-list/store-region';
import { summaryDates, visitSummariesUrl, type StoreVisitSummary } from './store-visit-summary';
import { StoreVisitorSummaryComponent } from './store-visitor-summary';

const kantoStore = {
  id: 'store-kanto',
  name: '新宿の店舗',
  locationId: district.identifierId,
  bbsAnalysisEnabled: true,
};
// 地区が未設定の店舗は、どちらの地方でも表示する。
const unknownRegionStore = {
  id: 'store-unknown',
  name: '地区未設定の店舗',
  locationId: null,
  bbsAnalysisEnabled: true,
};

function summary(storeId: string, visitDate: string, counts: [number, number, number]): StoreVisitSummary {
  const [maleCount, femaleCount, unknownGenderCount] = counts;
  return { storeId, visitDate, maleCount, femaleCount, unknownGenderCount };
}

/** 1つのマスに表示する合計と内訳。不明は人数があるときだけ表示する。 */
function cell(total: number | string, male: number | string, female: number | string, unknown?: number | string): string {
  return `合計${total}人男性${male}女性${female}${unknown === undefined ? '' : `不明${unknown}`}`;
}

const emptyCell = '合計0人';

describe('StoreVisitorSummaryComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-22T12:00:00+09:00'));
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    localStorage.clear();
    vi.useRealTimers();
  });

  function mount() {
    const fixture = TestBed.createComponent(StoreVisitorSummaryComponent);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    const http = TestBed.inject(HttpTestingController);
    const summaries = http.expectOne(request => request.url === visitSummariesUrl);
    const respond = (stores: readonly object[], rows: readonly StoreVisitSummary[] = []) => {
      http.expectOne(happingBarsUrl).flush(stores);
      http.expectOne(locationsUrl).flush([region, prefecture, district]);
      summaries.flush(rows);
      fixture.detectChanges();
    };
    const toggle = () => TestbedHarnessEnvironment.loader(fixture).getHarness(MatButtonToggleGroupHarness);
    const checked = async () =>
      Promise.all((await (await toggle()).getToggles({ checked: true })).map(button => button.getText()));
    const select = async (name: string) => (await (await toggle()).getToggles({ text: name }))[0].check();
    const rows = () =>
      Array.from(page.querySelectorAll('table tr'), row =>
        Array.from(row.children, element => element.textContent?.replace(/\s+/g, '')),
      );
    const storeNames = () => Array.from(page.querySelectorAll('tbody th'), cell => cell.textContent?.trim());
    return { fixture, page, http, summaries, respond, toggle, checked, select, rows, storeNames };
  }

  it('見出しの隣に関西・関東の切り替えを表示し、選んだ地方を次に開いたときの初期選択にする', async () => {
    const { page, respond, toggle, checked, select } = mount();
    respond([]);

    expect(page.querySelector('.list-heading > h1')?.textContent).toBe('店舗別人数集計');
    expect(page.querySelector('.list-heading > .region-toggle')).not.toBeNull();
    const toggles = await (await toggle()).getToggles();
    expect(await Promise.all(toggles.map(button => button.getText()))).toEqual(['関西', '関東']);
    expect(await checked()).toEqual(['関西']);

    await select('関東');
    expect(localStorage.getItem(storeRegionStorageKey)).toBe('関東');
    const reopened = mount();
    reopened.respond([]);
    expect(await reopened.checked()).toEqual(['関東']);
  });

  it('グラフに切り替えると表の代わりに2つのグラフを表示し、表に戻せる', () => {
    const { fixture, page, respond } = mount();
    respond([unknownRegionStore]);
    const press = (label: string) => {
      Array.from(page.querySelectorAll<HTMLButtonElement>('.view-toggle button'))
        .find(button => button.textContent?.trim() === label)!
        .click();
      fixture.detectChanges();
    };
    const titles = () => Array.from(page.querySelectorAll('.chart-panel h2'), title => title.textContent);

    expect(titles()).toEqual([]);
    press('グラフ');
    expect(titles()).toEqual(['日ごとの来店人数', '店舗ごとの7日間の合計']);
    expect(page.querySelector('table')).toBeNull();
    press('表');
    expect(titles()).toEqual([]);
    expect(page.querySelector('table')).not.toBeNull();
  });

  describe('一括集計', () => {
    function mountWithButton() {
      const view = mount();
      const button = view.page.querySelector<HTMLButtonElement>('.list-actions .list-action-button')!;
      const dialog = () => document.querySelector('[role="dialog"][aria-labelledby="bbs-analysis-progress-label"]');
      const step = () => dialog()?.querySelector('app-analysis-step')?.textContent?.trim();
      const run = () => {
        button.click();
        view.fixture.detectChanges();
        return view.http.expectOne(request => request.method === 'POST' && request.url === visitSummariesUrl);
      };
      return { ...view, button, dialog, step, run };
    }

    it('表示中の地方の店舗だけを集計する', async () => {
      const kansaiRegion = { ...region, identifierId: 'region-kansai', majorCategoryId: 'major-kansai', name: '関西' };
      const kansaiPrefecture = {
        ...prefecture,
        identifierId: 'prefecture-kansai',
        majorCategoryId: 'major-kansai',
        middleCategoryId: 'middle-osaka',
      };
      const kansaiDistrict = {
        ...district,
        identifierId: 'district-kansai',
        majorCategoryId: 'major-kansai',
        middleCategoryId: 'middle-osaka',
        minorCategoryId: 'minor-namba',
      };
      const kansaiStore = { ...kantoStore, id: 'store-kansai', name: '難波の店舗', locationId: 'district-kansai' };
      const { fixture, http, summaries, storeNames, select, button, run } = mountWithButton();
      http.expectOne(happingBarsUrl).flush([kantoStore, kansaiStore, unknownRegionStore]);
      http
        .expectOne(locationsUrl)
        .flush([region, prefecture, district, kansaiRegion, kansaiPrefecture, kansaiDistrict]);
      summaries.flush([]);
      fixture.detectChanges();

      expect(storeNames()).toEqual(['難波の店舗', '地区未設定の店舗']);
      const kansai = run();
      expect(kansai.request.params.getAll('storeId')).toEqual(['store-kansai', 'store-unknown']);
      kansai.flush(null, { status: 500, statusText: 'Internal Server Error' });
      fixture.detectChanges();

      await select('関東');
      fixture.detectChanges();
      const kanto = run();
      expect(kanto.request.params.getAll('storeId')).toEqual(['store-kanto', 'store-unknown']);
      kanto.flush(null, { status: 500, statusText: 'Internal Server Error' });
      fixture.detectChanges();
      expect(button.disabled).toBe(false);
    });

    it('表示中の地方に店舗がなければ押せない', () => {
      const { respond, button } = mountWithButton();
      respond([kantoStore]);
      expect(button.disabled).toBe(true);
    });

    it('前日までの7日間を1回でまとめて集計し、進行をダイアログに表示してから一覧を取得し直す', async () => {
      localStorage.setItem(storeRegionStorageKey, '関東');
      const toasts = spyOnToasts();
      const { fixture, http, respond, rows, button, dialog, step, run } = mountWithButton();
      expect(button.textContent?.trim()).toBe('一括集計');
      expect(button.disabled).toBe(true);
      respond([kantoStore]);
      expect(button.disabled).toBe(false);

      const request = run();
      expect(request.request.params.toString()).toBe('from=2026-12-15&to=2026-12-21&storeId=store-kanto');
      expect(button.disabled).toBe(true);
      expect(dialog()?.querySelector('#bbs-analysis-progress-label')?.textContent).toBe('一括集計');
      expect(step()).toBe('来店者集計中');

      request.flush(null, { status: 204, statusText: 'No Content' });
      fixture.detectChanges();
      expect(toasts()).toEqual([['一括集計に成功しました', 'success-toast']]);
      http.expectOne(happingBarsUrl).flush([kantoStore]);
      http.expectOne(locationsUrl).flush([region, prefecture, district]);
      http
        .expectOne(item => item.method === 'GET' && item.url === visitSummariesUrl)
        .flush([summary('store-kanto', '2026-12-21', [7, 7, 0])]);
      fixture.detectChanges();
      expect(rows()[1].at(-2)).toBe(cell(14, 7, 7));
      expect(button.disabled).toBe(false);
      await expect.poll(dialog, { timeout: 3000 }).toBeNull();
    });

    it.each([
      ['2026-12-23T04:59:59+09:00', 'from=2026-12-15&to=2026-12-21'],
      ['2026-12-23T05:00:00+09:00', 'from=2026-12-16&to=2026-12-22'],
    ])('画面を開いたままでも、押した時点の前日までを集計する（%s）', (now, params) => {
      const { respond, run } = mountWithButton();
      respond([unknownRegionStore]);
      vi.setSystemTime(new Date(now));
      expect(run().request.params.toString()).toBe(`${params}&storeId=store-unknown`);
    });

    it('集計に失敗したときは、表示中の一覧を残して知らせる', async () => {
      localStorage.setItem(storeRegionStorageKey, '関東');
      const toasts = spyOnToasts();
      const { fixture, respond, storeNames, button, dialog, run } = mountWithButton();
      respond([kantoStore]);

      run().flush(null, { status: 500, statusText: 'Internal Server Error' });
      fixture.detectChanges();
      expect(toasts()).toEqual([['一括集計に失敗しました', 'error-toast']]);
      expect(storeNames()).toEqual(['新宿の店舗']);
      expect(button.disabled).toBe(false);
      await expect.poll(dialog, { timeout: 3000 }).toBeNull();
    });
  });

  it('1列目に店舗名、2列目以降に前日までの7日間の日付と曜日、合計・男性・女性・不明の人数を並べ、最後の列に7日間の平均を表示する', () => {
    localStorage.setItem(storeRegionStorageKey, '関東');
    const { page, summaries, respond, rows } = mount();
    expect(summaries.request.params.toString()).toBe('from=2026-12-15&to=2026-12-21');
    respond(
      [unknownRegionStore, kantoStore],
      [summary('store-kanto', '2026-12-15', [1, 2, 3]), summary('store-unknown', '2026-12-21', [4, 0, 0])],
    );

    const dates = [
      '12/15(火)',
      '12/16(水)',
      '12/17(木)',
      '12/18(金)',
      '12/19(土)',
      '12/20(日)',
      '12/21(月)',
    ];
    expect(rows()).toEqual([
      ['店舗名', ...dates, '平均'],
      ['新宿の店舗', cell(6, 1, 2, 3), ...Array(6).fill(emptyCell), cell('0.9', '0.1', '0.3', '0.4')],
      ['地区未設定の店舗', ...Array(6).fill(emptyCell), cell(4, 4, 0), cell('0.6', '0.6', '0.0')],
    ]);

    // アイコンと棒の色で見分けられるよう、内訳ごとに区別する。
    for (const column of ['td:nth-child(2)', 'td.summary-average']) {
      const firstRow = page.querySelector(`tbody tr:first-child ${column}`)!;
      const icons = Array.from(firstRow.querySelectorAll('.visit-group'), item => [
        item.getAttribute('data-group'),
        item.querySelector('path')?.getAttribute('d'),
      ]);
      expect(icons).toEqual(visitGroups.map(({ key, path }) => [key, path]));
      const bars = Array.from(firstRow.querySelectorAll('.visit-bar > span'), bar => bar.getAttribute('data-group'));
      expect(bars).toEqual(visitGroups.map(({ key }) => key));
    }
  });

  it('店舗名の右横に、その店舗の来店人数詳細へのアイコンを表示する', async () => {
    localStorage.setItem(storeRegionStorageKey, '関東');
    const { fixture, page, respond } = mount();
    respond([kantoStore, unknownRegionStore]);

    const links = Array.from(page.querySelectorAll('tbody .summary-store span + a'));
    expect(links.map(link => [link.getAttribute('aria-label'), link.getAttribute('href')])).toEqual([
      ['新宿の店舗の詳細を表示', '/store-visitor-summary/store-kanto'],
      ['地区未設定の店舗の詳細を表示', '/store-visitor-summary/store-unknown'],
    ]);
    expect(links.every(link => link.querySelector('svg'))).toBe(true);

    const tooltip = await TestbedHarnessEnvironment.loader(fixture).getHarness(
      MatTooltipHarness.with({ selector: 'tbody tr:first-child a' }),
    );
    await tooltip.show();
    expect(await tooltip.getTooltipText()).toBe('詳細を表示');
  });

  it('表示中の店舗と日付の中で最も多い人数を基準に、背景の濃さを決める', () => {
    localStorage.setItem(storeRegionStorageKey, '関東');
    const { page, respond } = mount();
    respond(
      [kantoStore, unknownRegionStore],
      [summary('store-kanto', '2026-12-15', [5, 5, 0]), summary('store-unknown', '2026-12-15', [10, 10, 0])],
    );
    const heat = Array.from(page.querySelectorAll<HTMLElement>('tbody td:nth-child(2) .visit-cell'), item =>
      item.style.getPropertyValue('--visit-heat'),
    );
    expect(heat).toEqual(['0.5', '1']);
  });

  describe('7日間の概要', () => {
    const tiles = (page: HTMLElement) =>
      Array.from(page.querySelectorAll('.overview-tile'), tile => tile.textContent?.replace(/\s+/g, ''));

    it('選んだ地方の全店舗を合わせた合計・平均・最も多かった日・男女比を表示し、地方の切り替えに合わせる', async () => {
      const { fixture, page, respond, select } = mount();
      respond(
        [kantoStore, unknownRegionStore],
        [
          summary('store-kanto', '2026-12-19', [6, 2, 1]),
          summary('store-unknown', '2026-12-19', [0, 1, 0]),
          summary('store-unknown', '2026-12-20', [3, 1, 0]),
        ],
      );
      expect(tiles(page)).toEqual([
        '7日間の合計5人2026/12/15〜12/21',
        '1日の平均0.7人関西の1店舗の合計',
        '最も多かった日12/20(日)4人',
        '男女比男性60%女性40%',
      ]);

      await select('関東');
      fixture.detectChanges();
      expect(tiles(page)).toEqual([
        '7日間の合計14人2026/12/15〜12/21',
        '1日の平均2.0人関東の2店舗の合計',
        '最も多かった日12/19(土)10人',
        '男女比男性69%女性31%不明の1人を除く',
      ]);
    });

    it('全店舗が0人のときは、最も多かった日と男女比を出さない', () => {
      const { page, respond } = mount();
      respond([unknownRegionStore]);
      expect(tiles(page).slice(2)).toEqual(['最も多かった日—', '男女比—']);
    });

    it('店舗がないときは表示しない', () => {
      const { page, respond } = mount();
      respond([kantoStore]);
      expect(page.querySelector('.overview')).toBeNull();
    });
  });

  it('選んだ地方の店舗だけを並べ、切り替えても取得し直さない', async () => {
    const { fixture, respond, select, storeNames } = mount();
    respond([kantoStore, unknownRegionStore]);
    expect(storeNames()).toEqual(['地区未設定の店舗']);

    await select('関東');
    fixture.detectChanges();
    expect(storeNames()).toEqual(['新宿の店舗', '地区未設定の店舗']);
  });

  it('店舗一覧と同じく、BBS解析が無効な店舗も最後に並べる', () => {
    localStorage.setItem(storeRegionStorageKey, '関東');
    const { respond, storeNames } = mount();
    respond([{ ...kantoStore, id: 'store-disabled', name: '無効な店舗', bbsAnalysisEnabled: false }, kantoStore]);
    expect(storeNames()).toEqual(['新宿の店舗', '無効な店舗']);
  });

  it('場所マスタを取得できなくても、全店舗の集計を表示する', () => {
    const { fixture, http, summaries, rows, storeNames } = mount();
    http.expectOne(happingBarsUrl).flush([kantoStore, unknownRegionStore]);
    http.expectOne(locationsUrl).flush(null, { status: 500, statusText: 'Internal Server Error' });
    summaries.flush([summary('store-kanto', '2026-12-21', [7, 7, 0])]);
    fixture.detectChanges();

    expect(storeNames()).toEqual(['新宿の店舗', '地区未設定の店舗']);
    expect(rows()[1].slice(-2)).toEqual([cell(14, 7, 7), cell('2.0', '1.0', '1.0')]);
  });

  it('店舗がないときと取得に失敗したときは、一覧を出さずに知らせる', () => {
    const empty = mount();
    empty.respond([kantoStore]);
    expect(empty.page.querySelector('table')).toBeNull();
    expect(empty.page.textContent).toContain('登録済みの関西の店舗はありません。');

    const failed = mount();
    failed.http.expectOne(happingBarsUrl).flush([]);
    failed.http.expectOne(locationsUrl).flush([]);
    failed.summaries.flush(null, { status: 500, statusText: 'Internal Server Error' });
    failed.fixture.detectChanges();
    expect(failed.page.querySelector('[role="alert"]')?.textContent).toContain(
      '店舗別人数集計を取得できませんでした。',
    );
  });

  it.each([
    ['2026-12-22T04:59:59+09:00', '2026-12-14', '2026-12-20'],
    ['2026-12-22T05:00:00+09:00', '2026-12-15', '2026-12-21'],
    ['2027-01-03T12:00:00+09:00', '2026-12-27', '2027-01-02'],
  ])('日本時間の5:00に切り替わる日付の、前日までの7日間を集計する（%s）', (now, first, last) => {
    vi.setSystemTime(new Date(now));
    const dates = summaryDates();
    expect(dates).toHaveLength(7);
    expect([dates[0], dates[6]]).toEqual([first, last]);
  });
});
