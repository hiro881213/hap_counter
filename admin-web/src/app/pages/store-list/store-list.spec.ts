import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatButtonToggleGroupHarness, MatButtonToggleHarness } from '@angular/material/button-toggle/testing';
import { MatCheckboxHarness } from '@angular/material/checkbox/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatTooltipHarness } from '@angular/material/tooltip/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeleteConfirmationDialogComponent } from '../../shared/dialogs/delete-confirmation-dialog';
import {
  district,
  fixtureTimestamp,
  kanagawa,
  prefecture,
  region,
  ueno,
  yokohama,
} from '../../testing/location-fixtures';
import { spyOnToasts } from '../../testing/toast';
import { StoreListComponent } from './store-list';
import { storeRegionStorageKey } from './store-region';

const storesUrl = '/api/admin/happing-bars';
const locationsUrl = '/api/admin/locations';
const bbsUrl = 'https://example.org/bbs';
// BBS解析が有効でBBS URLがあり、一覧で選択できる店舗の共通項目。
const analyzableStore = {
  createdAt: fixtureTimestamp,
  updatedAt: fixtureTimestamp,
  hpBbsUrl: bbsUrl,
  bbsAnalysisEnabled: true,
};

describe('StoreListComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    localStorage.removeItem(storeRegionStorageKey);
  });

  function mount() {
    const toasts = spyOnToasts();
    const fixture = TestBed.createComponent(StoreListComponent);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    return {
      page,
      fixture,
      toasts,
      http: TestBed.inject(HttpTestingController),
      addButton: page.querySelector<HTMLButtonElement>('button[aria-label="店舗を追加"]')!,
    };
  }

  function selectRegion(page: HTMLElement, name: string) {
    Array.from(page.querySelectorAll<HTMLButtonElement>('.region-toggle button'))
      .find(button => button.textContent?.trim() === name)!
      .click();
  }

  it('disables addition and explains why if only regions and prefectures exist', async () => {
    const { page, fixture, http, addButton } = mount();
    http.expectOne(storesUrl).flush([]);
    http.expectOne(locationsUrl).flush([region, prefecture]);
    await fixture.whenStable();

    expect(addButton.disabled).toBe(true);
    const descriptionId = page.querySelector('.add-action')?.getAttribute('aria-describedby');
    expect(descriptionId).toBeTruthy();
    expect(document.getElementById(descriptionId!)?.textContent).toContain('地区が登録されていません');
  });

  it('displays the store count, identifiers under names, location breadcrumbs, and saved dates', () => {
    const { page, fixture, http, addButton } = mount();
    http.expectOne(storesUrl).flush([
      {
        id: 'store-a',
        name: '確認店舗',
        locationId: district.identifierId,
        identifier: 'RED_DRAGON',
        bbsAnalysisEnabled: true,
        createdAt: fixtureTimestamp,
        updatedAt: '2026-01-16T06:07:08Z',
      },
      { id: 'store-b', name: '識別子なし', identifier: null, bbsAnalysisEnabled: true },
    ]);
    http.expectOne(locationsUrl).flush([region, prefecture, district]);
    selectRegion(page, '関東');
    fixture.detectChanges();

    expect(addButton.disabled).toBe(false);
    expect(page.querySelector('h1')?.textContent).toBe('店舗一覧');
    expect(page.querySelector('.list-count')?.textContent).toBe('2件');
    expect(page.querySelector('app-admin-list')?.hasAttribute('title')).toBe(false);
    // 表の一覧は、カード表示にせず枠を付けたまま表示する。
    expect(page.querySelector('app-admin-list')?.classList.contains('cards')).toBe(false);
    expect(Array.from(page.querySelectorAll('.store-place-name'), cell => cell.textContent?.trim())).toEqual([
      '東京都',
      '新宿',
    ]);
    expect(Array.from(page.querySelectorAll('th'), cell => cell.textContent?.trim())).toEqual([
      '',
      '店舗名',
      '場所',
      '直近のBBS解析',
      'リンク',
      '登録日付',
      '更新日付',
      '',
    ]);
    expect(
      Array.from(page.querySelectorAll('.list-heading-cell'), cell => [
        cell.querySelector('a')?.textContent,
        cell.querySelector('.list-subtext')?.textContent,
      ]),
    ).toEqual([
      ['確認店舗', 'RED_DRAGON'],
      ['識別子なし', undefined],
    ]);
    // 頭文字は読み上げず、識別子があればその最初の英数字、なければ店舗名の最初の文字を表示する。
    const avatars = Array.from(page.querySelectorAll('.list-heading-cell .store-avatar'));
    expect(avatars.map(avatar => [avatar.textContent, avatar.getAttribute('aria-hidden')])).toEqual([
      ['R', 'true'],
      ['識', 'true'],
    ]);
    expect(
      Array.from(page.querySelectorAll('tbody tr:first-child .list-timestamp'), cell => cell.textContent?.trim()),
    ).toEqual(['26/01/15 12:04:05', '26/01/16 15:07:08']);
  });

  it('hides the store count until the list is loaded and when loading fails, and shows it for an empty list', () => {
    const { page, fixture, http } = mount();
    const count = () => page.querySelector('.list-count')?.textContent;
    expect(count()).toBeUndefined();

    http.expectOne(storesUrl).flush(null, { status: 500, statusText: 'Server Error' });
    http.match(locationsUrl);
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('店舗一覧を取得できませんでした');
    expect(count()).toBeUndefined();

    page.querySelector<HTMLButtonElement>('button[aria-label="店舗一覧を更新"]')!.click();
    http.expectOne(storesUrl).flush([]);
    http.expectOne(locationsUrl).flush([]);
    fixture.detectChanges();
    expect(count()).toBe('0件');
  });

  it('opens the BBS detail when the analysis status in a row is clicked', () => {
    const { page, fixture, http } = mount();
    http.expectOne(storesUrl).flush([{ id: 'store-a', name: '店舗A', ...analyzableStore }]);
    http.expectOne(locationsUrl).flush([]);
    fixture.detectChanges();

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    page.querySelector<HTMLElement>('app-analysis-status')!.click();
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/stores', 'store-a', 'bbs-analysis']);
  });

  it('selects stores with the checkboxes at the left edge without opening the BBS detail', async () => {
    const { page, fixture, http } = mount();
    const stores = [
      { id: 'store-a', name: '店舗A', ...analyzableStore },
      { id: 'store-b', name: '店舗B', ...analyzableStore },
      { id: 'store-c', name: 'BBSなし', ...analyzableStore, hpBbsUrl: null },
    ];
    http.expectOne(storesUrl).flush(stores);
    http.expectOne(locationsUrl).flush([]);
    await fixture.whenStable();

    const loader = TestbedHarnessEnvironment.loader(fixture);
    const all = await loader.getHarness(MatCheckboxHarness.with({ ancestor: 'thead' }));
    const [rowA, rowB, rowWithoutBbs] = await loader.getAllHarnesses(
      MatCheckboxHarness.with({ ancestor: 'tbody td:first-child' }),
    );
    expect(Array.from(page.querySelectorAll('tr > :first-child input[type="checkbox"]'), box => box.ariaLabel)).toEqual(
      ['すべての店舗を選択', '店舗Aを選択', '店舗Bを選択', 'BBSなしを選択'],
    );
    expect(await rowA.isDisabled()).toBe(false);
    expect(await rowWithoutBbs.isDisabled()).toBe(true);
    const tooltip = await loader.getHarness(
      MatTooltipHarness.with({ selector: 'tbody tr:last-child .list-select-cell' }),
    );
    await tooltip.show();
    expect(await tooltip.getTooltipText()).toBe('BBS URLが未設定です');

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await rowA.check();
    page.querySelector<HTMLElement>('tbody tr .list-select-cell')!.click();
    expect(navigate).not.toHaveBeenCalled();
    expect(await rowA.isChecked()).toBe(true);
    expect(await all.isIndeterminate()).toBe(true);
    expect(page.querySelectorAll('.store-row-selected')).toHaveLength(1);

    await rowB.check();
    expect(await rowWithoutBbs.isChecked()).toBe(false);
    expect(await all.isChecked()).toBe(true);
    expect(await all.isIndeterminate()).toBe(false);

    await all.uncheck();
    expect(await rowA.isChecked()).toBe(false);
    expect(await rowB.isChecked()).toBe(false);

    await all.check();
    expect(await rowA.isChecked()).toBe(true);
    expect(await rowB.isChecked()).toBe(true);
    expect(await rowWithoutBbs.isChecked()).toBe(false);
    expect(page.querySelectorAll('.store-row-selected')).toHaveLength(2);
  });

  it('shows stores with BBS analysis disabled as inactive without a checkbox or a link to the BBS detail', async () => {
    const { page, fixture, http } = mount();
    http.expectOne(storesUrl).flush([
      { id: 'store-a', name: '店舗A', ...analyzableStore },
      { id: 'store-b', name: '解析なし', ...analyzableStore, bbsAnalysisEnabled: false },
    ]);
    http.expectOne(locationsUrl).flush([]);
    await fixture.whenStable();

    const [enabledRow, disabledRow] = Array.from(page.querySelectorAll<HTMLElement>('tbody tr'));
    expect(enabledRow.classList).not.toContain('store-row-disabled');
    expect(disabledRow.classList).toContain('store-row-disabled');
    expect(disabledRow.querySelector('mat-checkbox')).toBeNull();
    expect(disabledRow.querySelector('.list-heading-cell a')).toBeNull();
    expect(disabledRow.querySelector('.list-heading-cell')?.textContent).toContain('解析なし');
    expect(disabledRow.querySelector('button[aria-label="解析なしを更新"]')).not.toBeNull();

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    disabledRow.querySelector<HTMLElement>('app-analysis-status')!.click();
    expect(navigate).not.toHaveBeenCalled();

    // すべて選択しても、BBS解析が無効な店舗は選択の対象にならない。
    const loader = TestbedHarnessEnvironment.loader(fixture);
    await (await loader.getHarness(MatCheckboxHarness.with({ ancestor: 'thead' }))).check();
    expect(page.querySelectorAll('.store-row-selected')).toHaveLength(1);
    expect(page.querySelector('.store-row-selected')).toBe(enabledRow);
  });

  it('disables selecting all stores if no store has a BBS URL', async () => {
    const { fixture, http } = mount();
    http.expectOne(storesUrl).flush([{ id: 'store-a', name: '店舗A', ...analyzableStore, hpBbsUrl: null }]);
    http.expectOne(locationsUrl).flush([]);
    await fixture.whenStable();

    const loader = TestbedHarnessEnvironment.loader(fixture);
    expect(await (await loader.getHarness(MatCheckboxHarness.with({ ancestor: 'thead' }))).isDisabled()).toBe(true);
    expect(await (await loader.getHarness(MatCheckboxHarness.with({ ancestor: 'tbody' }))).isDisabled()).toBe(true);
  });

  it('places the Kansai and Kanto region toggle at the top left next to the title with Kansai selected', async () => {
    const { fixture, page, http } = mount();
    http.expectOne(storesUrl).flush([]);
    http.expectOne(locationsUrl).flush([]);
    const group = await TestbedHarnessEnvironment.loader(fixture).getHarness(MatButtonToggleGroupHarness);
    const toggles = await group.getToggles();
    expect(await Promise.all(toggles.map(toggle => toggle.getText()))).toEqual(['関西', '関東']);
    expect(await toggles[0].isChecked()).toBe(true);
    expect(await toggles[1].isChecked()).toBe(false);
    expect(page.querySelector('.list-heading > .region-toggle')).not.toBeNull();
    expect(page.querySelector('.list-actions .region-toggle')).toBeNull();
  });

  it('shows only the stores in the selected region and keeps stores without a known region in both', async () => {
    const { page, fixture, http } = mount();
    const kansai = {
      ...region,
      identifierId: 'region-kansai',
      majorCategoryId: 'major-kansai',
      name: '関西',
      identifier: 'Kansai',
    };
    const osaka = {
      ...prefecture,
      identifierId: 'prefecture-osaka',
      majorCategoryId: 'major-kansai',
      middleCategoryId: 'middle-osaka',
      name: '大阪府',
      identifier: 'Osaka',
    };
    const kyobashi = {
      ...district,
      identifierId: 'district-kyobashi',
      majorCategoryId: 'major-kansai',
      middleCategoryId: 'middle-osaka',
      minorCategoryId: 'minor-kyobashi',
      name: '京橋',
      identifier: 'Kyobashi',
    };
    const dates = { createdAt: fixtureTimestamp, updatedAt: fixtureTimestamp };
    http.expectOne(storesUrl).flush([
      { id: 'store-kansai', name: '関西の店舗', locationId: kyobashi.identifierId, hpBbsUrl: bbsUrl, ...dates },
      { id: 'store-kanto', name: '関東の店舗', locationId: district.identifierId, hpBbsUrl: bbsUrl, ...dates },
      { id: 'store-unknown', name: '場所なし', locationId: null, ...dates },
    ]);
    http.expectOne(locationsUrl).flush([region, prefecture, district, kansai, osaka, kyobashi]);
    fixture.detectChanges();
    const names = () => Array.from(page.querySelectorAll('.store-detail-link'), link => link.textContent?.trim());
    const count = () => page.querySelector('.list-count')?.textContent;

    expect(names()).toEqual(['関西の店舗', '場所なし']);
    expect(count()).toBe('2件');
    // 地方は切り替えボタンで分かるため、場所は都道府県から表示する。
    expect(Array.from(page.querySelectorAll('.store-place-name'), cell => cell.textContent?.trim())).toEqual([
      '大阪府',
      '京橋',
    ]);

    const loader = TestbedHarnessEnvironment.loader(fixture);
    await (await loader.getHarness(MatCheckboxHarness.with({ ancestor: 'thead' }))).check();
    selectRegion(page, '関東');
    fixture.detectChanges();
    expect(names()).toEqual(['関東の店舗', '場所なし']);
    expect(count()).toBe('2件');
    // 非表示になった関西の店舗は選択から外れ、一括解析の対象にならない。
    expect(await (await loader.getHarness(MatCheckboxHarness.with({ ancestor: 'thead' }))).isChecked()).toBe(false);
  });

  it('sorts stores with BBS analysis enabled first, then by the reading of prefectures and districts, then disabled stores', () => {
    const { page, fixture, http } = mount();
    const dates = { createdAt: fixtureTimestamp, updatedAt: fixtureTimestamp };
    // 一覧APIは店舗名順に返す。
    http.expectOne(storesUrl).flush([
      { id: 'a', name: 'A横浜無効', locationId: yokohama.identifierId, bbsAnalysisEnabled: false, ...dates },
      { id: 'b', name: 'B場所なし有効', locationId: null, ...analyzableStore },
      { id: 'c', name: 'C上野有効', locationId: ueno.identifierId, ...analyzableStore },
      { id: 'd', name: 'D新宿無効', locationId: district.identifierId, bbsAnalysisEnabled: false, ...dates },
      { id: 'e', name: 'E横浜有効', locationId: yokohama.identifierId, ...analyzableStore },
      { id: 'f', name: 'F新宿有効', locationId: district.identifierId, ...analyzableStore },
      { id: 'g', name: 'G上野有効', locationId: ueno.identifierId, ...analyzableStore },
    ]);
    // 場所の並びではなく、識別子の読み（かながわ→とうきょう、うえの→しんじゅく）の順に並べる。
    http.expectOne(locationsUrl).flush([region, prefecture, district, ueno, kanagawa, yokohama]);
    selectRegion(page, '関東');
    fixture.detectChanges();

    expect(Array.from(page.querySelectorAll('.store-detail-link'), link => link.textContent?.trim())).toEqual([
      'E横浜有効',
      'C上野有効',
      'G上野有効',
      'F新宿有効',
      'B場所なし有効',
      'A横浜無効',
      'D新宿無効',
    ]);
  });

  it('saves the selected region and selects it first when the list is opened again', async () => {
    localStorage.setItem(storeRegionStorageKey, '未知の地方');
    const first = mount();
    first.http.expectOne(storesUrl).flush([]);
    first.http.expectOne(locationsUrl).flush([]);
    const toggles = async (fixture: typeof first.fixture) =>
      (await TestbedHarnessEnvironment.loader(fixture).getHarness(MatButtonToggleGroupHarness)).getToggles({
        checked: true,
      });
    expect(await (await toggles(first.fixture))[0].getText()).toBe('関西');

    selectRegion(first.page, '関東');
    expect(localStorage.getItem(storeRegionStorageKey)).toBe('関東');
    first.fixture.destroy();

    const second = mount();
    second.http.expectOne(storesUrl).flush([]);
    second.http.expectOne(locationsUrl).flush([]);
    expect(await (await toggles(second.fixture))[0].getText()).toBe('関東');
    expect(second.page.textContent).toContain('登録済みの関東の店舗はありません。');
  });

  it('places the bulk BBS analysis button at the top right and enables it only while stores are selected', async () => {
    const { page, fixture, http } = mount();
    const button = () =>
      Array.from(page.querySelectorAll<HTMLButtonElement>('.list-actions button')).find(
        item => item.textContent?.trim() === '一括BBS解析',
      );
    expect(button()?.disabled).toBe(true);

    http.expectOne(storesUrl).flush([{ id: 'store-a', name: '店舗A', ...analyzableStore }]);
    http.expectOne(locationsUrl).flush([]);
    await fixture.whenStable();
    expect(page.querySelector('.list-actions > button')).toBe(button());
    expect(button()?.disabled).toBe(true);

    const loader = TestbedHarnessEnvironment.loader(fixture);
    await (await loader.getHarness(MatCheckboxHarness.with({ ancestor: 'tbody' }))).check();
    expect(button()?.disabled).toBe(false);
  });

  describe('bulk BBS analysis', () => {
    const progressDialog = '[role="dialog"][aria-labelledby="bbs-analysis-progress-label"]';
    const stores = [
      { id: 'store-a', name: '店舗A', ...analyzableStore },
      { id: 'store-b', name: '店舗B', ...analyzableStore },
      { id: 'store-c', name: '店舗C', ...analyzableStore },
    ];

    async function startBulkAnalysis() {
      const mounted = mount();
      const { page, fixture, http } = mounted;
      http.expectOne(storesUrl).flush(stores);
      http.expectOne(locationsUrl).flush([]);
      await fixture.whenStable();
      const loader = TestbedHarnessEnvironment.loader(fixture);
      const [rowA, , rowC] = await loader.getAllHarnesses(MatCheckboxHarness.with({ ancestor: 'tbody' }));
      await rowA.check();
      await rowC.check();
      const button = Array.from(page.querySelectorAll<HTMLButtonElement>('.list-actions button')).find(
        item => item.textContent?.trim() === '一括BBS解析',
      )!;
      button.click();
      fixture.detectChanges();
      const runs = http.match({ method: 'POST', url: '/batch-api/analyze-bbs' });
      const dialog = document.querySelector(progressDialog);
      const steps = () => {
        fixture.detectChanges();
        return Array.from(dialog!.querySelectorAll('app-analysis-step'), step => [
          step.getAttribute('data-state'),
          step.querySelector('.step-label')?.textContent?.trim(),
        ]);
      };
      return { ...mounted, button, runs, dialog, steps };
    }

    function expectReload(http: HttpTestingController) {
      http.expectOne({ method: 'GET', url: storesUrl }).flush(stores);
      http.expectOne(locationsUrl).flush([]);
    }

    it('analyzes the selected stores in parallel until the saved post and then counts visitors', async () => {
      const { http, button, runs, dialog, steps, toasts } = await startBulkAnalysis();

      expect(runs.map(run => run.request.body)).toEqual([
        { storeId: 'store-a', skipRecentSuccess: false, untilSavedPost: true },
        { storeId: 'store-c', skipRecentSuccess: false, untilSavedPost: true },
      ]);
      expect(dialog?.querySelector('#bbs-analysis-progress-label')?.textContent).toBe('一括BBS解析');
      expect(steps()).toEqual([
        ['running', '店舗A'],
        ['running', '店舗C'],
        ['pending', '人数解析'],
      ]);
      expect(dialog?.querySelectorAll('[role="progressbar"]')).toHaveLength(2);
      expect(dialog?.querySelector('app-analysis-step')?.textContent?.replace(/\s/g, '')).toBe('店舗A中');
      expect(button.disabled).toBe(true);

      runs[1].flush({ html: '' });
      expect(steps()).toEqual([
        ['running', '店舗A'],
        ['done', '店舗C'],
        ['pending', '人数解析'],
      ]);
      http.expectNone('/batch-api/analyze-visitors');

      runs[0].flush(null, { status: 422, statusText: 'Unprocessable Content' });
      expect(steps()).toEqual([
        ['failed', '店舗A'],
        ['done', '店舗C'],
        ['running', '人数解析中'],
      ]);
      const visitors = http.expectOne({ method: 'POST', url: '/batch-api/analyze-visitors' });
      visitors.flush(null, { status: 204, statusText: 'No Content' });
      expect(steps()).toEqual([
        ['failed', '店舗A'],
        ['done', '店舗C'],
        ['done', '人数解析完了'],
      ]);
      expect(toasts()).toEqual([['一括BBS解析に失敗しました', 'error-toast']]);
      expectReload(http);
      await vi.waitFor(() => expect(document.querySelector(progressDialog)).toBeNull());
    });

    it('reports success after every store and the visitor count succeed', async () => {
      const { http, runs, steps, toasts } = await startBulkAnalysis();
      runs.forEach(run => run.flush({ html: '' }));
      http.expectOne('/batch-api/analyze-visitors').flush(null);
      expect(steps().at(-1)).toEqual(['done', '人数解析完了']);
      expect(toasts()).toEqual([['一括BBS解析に成功しました', 'success-toast']]);
      expectReload(http);
    });

    it('reports a visitor count failure', async () => {
      const { http, runs, toasts } = await startBulkAnalysis();
      runs.forEach(run => run.flush({ html: '' }));
      http.expectOne('/batch-api/analyze-visitors').flush(null, { status: 422, statusText: 'Unprocessable Content' });
      expect(toasts()).toEqual([['人数解析に失敗しました', 'error-toast']]);
      expectReload(http);
    });

    it('skips counting visitors if no store succeeds', async () => {
      const { http, runs, steps, toasts } = await startBulkAnalysis();
      runs.forEach(run => run.flush(null, { status: 422, statusText: 'Unprocessable Content' }));
      http.expectNone('/batch-api/analyze-visitors');
      expect(steps()).toEqual([
        ['failed', '店舗A'],
        ['failed', '店舗C'],
        ['skipped', '人数解析スキップ'],
      ]);
      expect(toasts()).toEqual([['一括BBS解析に失敗しました', 'error-toast']]);
      expectReload(http);
    });
  });

  it('keeps the selection of remaining selectable stores after reloading the list', async () => {
    const { page, fixture, http } = mount();
    http.expectOne(storesUrl).flush([
      { id: 'store-a', name: '店舗A', ...analyzableStore },
      { id: 'store-b', name: '店舗B', ...analyzableStore },
      { id: 'store-c', name: '店舗C', ...analyzableStore },
    ]);
    http.expectOne(locationsUrl).flush([]);
    await fixture.whenStable();

    const loader = TestbedHarnessEnvironment.loader(fixture);
    await (await loader.getHarness(MatCheckboxHarness.with({ ancestor: 'thead' }))).check();

    // BBS URLを消した店舗とBBS解析を無効にした店舗は、一覧の更新で選択から外れる。
    page.querySelector<HTMLButtonElement>('button[aria-label="店舗一覧を更新"]')!.click();
    http.expectOne(storesUrl).flush([
      { id: 'store-a', name: '店舗A', ...analyzableStore, hpBbsUrl: null },
      { id: 'store-b', name: '店舗B', ...analyzableStore },
      { id: 'store-c', name: '店舗C', ...analyzableStore, bbsAnalysisEnabled: false },
      { id: 'store-d', name: '店舗D', ...analyzableStore },
    ]);
    http.expectOne(locationsUrl).flush([]);
    await fixture.whenStable();

    const boxes = await loader.getAllHarnesses(MatCheckboxHarness.with({ ancestor: 'tbody' }));
    const checked = await Promise.all(boxes.map(box => box.isChecked()));
    expect(checked).toEqual([false, true, false]);
    expect(await boxes[0].isDisabled()).toBe(true);
    expect(page.querySelectorAll('.store-row-selected')).toHaveLength(1);
    const all = await loader.getHarness(MatCheckboxHarness.with({ ancestor: 'thead' }));
    expect(await all.isIndeterminate()).toBe(true);
  });

  it('shows an overview of the stores with BBS analysis enabled above the list', () => {
    const { page, fixture, http } = mount();
    const store = { ...analyzableStore, locationId: district.identifierId };
    http.expectOne(storesUrl).flush([
      {
        ...store,
        id: 'a',
        name: 'A',
        bbsAnalyticsStatus: 'SUCCESS',
        bbsAnalyticsLastExecutedAt: '2026-12-22T15:36:00Z',
      },
      { ...store, id: 'b', name: 'B', bbsAnalyticsStatus: 'ERROR', bbsAnalyticsLastExecutedAt: '2026-12-21T15:36:00Z' },
      { ...store, id: 'c', name: 'C', bbsAnalysisEnabled: false, bbsAnalyticsStatus: 'ERROR' },
    ]);
    http.expectOne(locationsUrl).flush([region, prefecture, district]);
    selectRegion(page, '関東');
    fixture.detectChanges();
    const tiles = Array.from(page.querySelectorAll('.overview-tile'), tile => tile.textContent?.replace(/\s+/g, ''));
    expect(tiles).toEqual([
      'BBS解析が有効2店舗関東の3店舗のうち',
      '直近の解析に成功1店舗',
      '直近の解析に失敗1店舗',
      '最後の解析00:362026/12/23',
    ]);
    expect(page.querySelector('.overview-alert')?.textContent).toContain('失敗');
  });

  describe('visitor counts', () => {
    const liveUrl = '/api/admin/visit-summaries/live';
    const stores = [
      { ...analyzableStore, id: 'a', name: 'A', bbsAnalyticsStatus: 'SUCCESS' },
      { ...analyzableStore, id: 'b', name: 'B' },
      { ...analyzableStore, id: 'c', name: 'C', bbsAnalysisEnabled: false },
    ];
    const visits = [{ storeId: 'a', visitDate: '2026-12-24', maleCount: 25, femaleCount: 11, unknownGenderCount: 2 }];
    const text = (element: Element) => element.textContent?.replace(/\s+/g, '');

    beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
    afterEach(() => vi.useRealTimers());

    async function openVisits(now = '2026-12-25T05:00:00+09:00', { bars = stores, places = [] as object[] } = {}) {
      vi.setSystemTime(new Date(now));
      const mounted = mount();
      const { page, fixture, http } = mounted;
      http.expectOne(storesUrl).flush(bars);
      http.expectOne(locationsUrl).flush(places);
      fixture.detectChanges();
      const select = async (name: string) => {
        const loader = TestbedHarnessEnvironment.loader(fixture);
        await (await loader.getHarness(MatButtonToggleHarness.with({ text: name }))).check();
      };
      await select('人数');
      const live = () => http.expectOne(request => request.url === liveUrl);
      const rows = () => {
        fixture.detectChanges();
        return Array.from(page.querySelectorAll('tbody tr'), row => [
          row.querySelector('.store-detail-link')?.textContent,
          ...Array.from(row.querySelectorAll('.store-visit, .store-visit-ratio'), text),
        ]);
      };
      return { ...mounted, select, live, rows };
    }

    it('shows the counts in the table instead of the places, links, and dates, and switches back', async () => {
      const { page, select, live, rows } = await openVisits();
      const headings = () => Array.from(page.querySelectorAll('th'), cell => cell.textContent?.trim());
      expect(rows()).toEqual(['A', 'B', 'C'].map(name => [name, '-', '-', '-', '-', '-']));
      live().flush(visits);
      // 女性比率は不明を除いて計算する。
      // 来店情報がない店舗は0人とし、BBS解析が無効な店舗は人数を表示しない。
      expect(rows()).toEqual([
        ['A', '25', '11', '2', '38', '31%'],
        ['B', '0', '0', '0', '0', '-'],
        ['C', '-', '-', '-', '-', '-'],
      ]);
      expect(headings()).toEqual(['', '店舗名', '男性', '女性', '不明', '合計', '女性比率', '直近のBBS解析', '']);
      expect(page.querySelector('.store-place, .store-links, .list-timestamp')).toBeNull();
      expect(Array.from(page.querySelectorAll('.overview-tile'), text)).toEqual([
        '今日の合計38人2026/12/25・関西の2店舗',
        '男性25人',
        '女性11人',
        '不明2人',
      ]);

      await select('一覧');
      expect(headings()).toEqual(['', '店舗名', '場所', '直近のBBS解析', 'リンク', '登録日付', '更新日付', '']);
      expect(page.querySelector('.store-visit')).toBeNull();
    });

    it.each([
      ['2026-12-25T04:59:59+09:00', '2026-12-24'],
      ['2026-12-25T05:00:00+09:00', '2026-12-25'],
    ])('requests the counts of the business day at %s', async (now, date) => {
      const { live } = await openVisits(now);
      const request = live();
      expect(request.request.params.get('date')).toBe(date);
      request.flush([]);
    });

    it('loads the counts again when the list is refreshed and reports a failure without hiding the stores', async () => {
      const { page, http, live, rows } = await openVisits();
      live().flush(visits);
      page.querySelector<HTMLButtonElement>('button[aria-label="店舗一覧を更新"]')!.click();
      http.expectOne(storesUrl).flush(stores);
      http.expectOne(locationsUrl).flush([]);
      live().flush(null, { status: 500, statusText: 'Server Error' });
      expect(rows().map(([name, male]) => [name, male])).toEqual(['A', 'B', 'C'].map(name => [name, '-']));
      expect(page.querySelector('[role="alert"]')?.textContent).toContain('来店人数を取得できませんでした');
    });

    it('totals only the stores in the selected region', async () => {
      const kanto = { ...stores[0], id: 'kanto', name: '関東の店舗', locationId: district.identifierId };
      const { page, live, rows } = await openVisits(undefined, {
        bars: [stores[0], kanto],
        places: [region, prefecture, district],
      });
      live().flush([...visits, { ...visits[0], storeId: 'kanto', maleCount: 1, femaleCount: 3 }]);
      const total = () => text(page.querySelector('.overview-total .overview-value')!);
      expect(rows().map(([name]) => name)).toEqual(['A']);
      expect(total()).toBe('38人');

      // 場所が分からない店舗は、どちらの地方でも表示して合計に含める。
      selectRegion(page, '関東');
      expect(rows().map(([name]) => name)).toEqual(['A', '関東の店舗']);
      expect(total()).toBe('44人');
    });

    it('sorts the stores by the total count only while the counts are shown', async () => {
      const bars = [
        { ...stores[2], id: 'disabled', name: '無効' },
        ...['少', '同数1', '0人', '同数2', '多'].map(name => ({ ...analyzableStore, id: name, name })),
      ];
      const { page, select, live, rows } = await openVisits(undefined, { bars });
      const names = () => rows().map(([name]) => name);
      const placeOrder = ['少', '同数1', '0人', '同数2', '多', '無効'];
      // 人数を取得するまでは、一覧と同じ順にする。
      expect(names()).toEqual(placeOrder);

      const visit = (storeId: string, maleCount: number, femaleCount: number, unknownGenderCount: number) => ({
        storeId,
        visitDate: '2026-12-25',
        maleCount,
        femaleCount,
        unknownGenderCount,
      });
      // 男女だけでなく不明も含めた合計で比べ、同じ人数なら一覧の順を保つ。無効な店舗は人数があっても最後にする。
      live().flush([
        visit('少', 2, 0, 0),
        visit('同数1', 3, 0, 0),
        visit('同数2', 0, 1, 2),
        visit('多', 1, 1, 8),
        visit('disabled', 50, 0, 0),
      ]);
      expect(names()).toEqual(['多', '同数1', '同数2', '少', '0人', '無効']);
      expect(Array.from(page.querySelectorAll('.store-visit-total'), text)).toEqual(['10', '3', '3', '2', '0', '-']);

      await select('一覧');
      expect(names()).toEqual(placeOrder);
    });

    it('cancels an unfinished request when the counts are opened again', async () => {
      const { select, live, rows } = await openVisits();
      const first = live();
      await select('一覧');
      await select('人数');
      expect(first.cancelled).toBe(true);
      live().flush(visits);
      expect(rows()[0]).toEqual(['A', '25', '11', '2', '38', '31%']);
    });

    it('loads the counts again after a bulk analysis', async () => {
      const { page, fixture, http, live, rows } = await openVisits();
      live().flush([]);
      const loader = TestbedHarnessEnvironment.loader(fixture);
      await (await loader.getHarness(MatCheckboxHarness.with({ ancestor: 'tbody' }))).check();
      page.querySelector<HTMLButtonElement>('.bulk-analysis-button')!.click();
      http.expectOne('/batch-api/analyze-bbs').flush({ html: '' });
      http.expectOne('/batch-api/analyze-visitors').flush(null);
      http.expectOne(storesUrl).flush(stores);
      http.expectOne(locationsUrl).flush([]);
      live().flush(visits);
      expect(rows()[0]).toEqual(['A', '25', '11', '2', '38', '31%']);
    });

    it('shares the selection for the bulk analysis with the list', async () => {
      const { page, fixture, live, select } = await openVisits();
      live().flush(visits);
      const loader = TestbedHarnessEnvironment.loader(fixture);
      const [all, storeA] = await loader.getAllHarnesses(MatCheckboxHarness.with({ ancestor: 'table' }));
      await storeA.check();
      expect(await all.isIndeterminate()).toBe(true);
      await select('一覧');
      expect(page.querySelectorAll('.store-row-selected')).toHaveLength(1);
    });
  });

  it('shows the latest BBS analysis status and only shows the execution time after an analysis', () => {
    const { page, fixture, http } = mount();
    const dates = { createdAt: fixtureTimestamp, updatedAt: fixtureTimestamp };
    const bbsAnalyticsLastExecutedAt = '2026-01-16T06:07:08Z';
    http.expectOne(storesUrl).flush([
      { id: 'store-a', name: '店舗A', bbsAnalyticsStatus: 'SUCCESS', bbsAnalyticsLastExecutedAt, ...dates },
      { id: 'store-b', name: '店舗B', bbsAnalyticsStatus: 'ERROR', bbsAnalyticsLastExecutedAt, ...dates },
      { id: 'store-c', name: '店舗C', bbsAnalyticsStatus: 'PENDING', bbsAnalyticsLastExecutedAt: null, ...dates },
      { id: 'store-d', name: '店舗D', ...dates },
    ]);
    http.expectOne(locationsUrl).flush([]);
    fixture.detectChanges();

    expect(
      Array.from(page.querySelectorAll('.store-analysis'), cell => [
        cell.querySelector('.analysis-status-icon')?.textContent?.trim(),
        cell.querySelector('time')?.textContent?.trim(),
      ]),
    ).toEqual([
      ['成功', '26/01/16 15:07:08'],
      ['失敗', '26/01/16 15:07:08'],
      ['未実行', undefined],
      ['未実行', undefined],
    ]);
  });

  it('posts the selected district, shows progress, and reloads after saving', () => {
    const { page, fixture, http, addButton, toasts } = mount();
    const places = [region, prefecture, district];
    http.expectOne(storesUrl).flush([]);
    http.expectOne(locationsUrl).flush(places);
    fixture.detectChanges();

    const body = { name: '確認店舗', locationId: district.identifierId };
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of(body),
    } as unknown as ReturnType<MatDialog['open']>);
    addButton.click();
    fixture.detectChanges();
    expect(page.querySelector('[role="progressbar"]')).not.toBeNull();
    const save = http.expectOne({ method: 'POST', url: storesUrl });
    expect(save.request.body).toEqual(body);
    const store = { id: 'store-a', ...body, createdAt: fixtureTimestamp, updatedAt: fixtureTimestamp };
    expect(toasts()).toEqual([]);
    save.flush(store);
    expect(toasts()).toEqual([['保存に成功しました', 'success-toast']]);
    http.expectOne({ method: 'GET', url: storesUrl }).flush([store]);
    http.expectOne(locationsUrl).flush(places);
    fixture.detectChanges();
    selectRegion(page, '関東');
    fixture.detectChanges();

    expect(page.querySelector('[role="progressbar"]')).toBeNull();
    expect(page.querySelector('tbody')?.textContent).toContain('確認店舗');
  });

  it('shows only configured HP and BBS links with URL tooltips and opens them outside the editor', async () => {
    const { page, fixture, http } = mount();
    const homeUrl = 'https://example.com/';
    const dates = { createdAt: fixtureTimestamp, updatedAt: fixtureTimestamp };
    http.expectOne(storesUrl).flush([
      { id: 'store-a', name: '店舗A', hpHomeUrl: homeUrl, hpBbsUrl: null, ...dates },
      { id: 'store-b', name: '店舗B', hpHomeUrl: null, hpBbsUrl: bbsUrl, ...dates },
      { id: 'store-c', name: '店舗C', hpHomeUrl: homeUrl, hpBbsUrl: bbsUrl, ...dates },
      { id: 'store-d', name: '店舗D', ...dates },
    ]);
    http.expectOne(locationsUrl).flush([]);
    await fixture.whenStable();

    expect(
      Array.from(page.querySelectorAll('.store-links'), cell =>
        Array.from(cell.querySelectorAll('a'), link => [link.textContent?.trim(), link.href]),
      ),
    ).toEqual([
      [['HP', homeUrl]],
      [['BBS', bbsUrl]],
      [
        ['HP', homeUrl],
        ['BBS', bbsUrl],
      ],
      [],
    ]);
    expect(page.querySelector('tbody tr:last-child .store-links')?.textContent?.trim()).toBe('-');

    const loader = TestbedHarnessEnvironment.loader(fixture);
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    for (const [label, url] of [
      ['店舗AのHPを新しいタブで開く', homeUrl],
      ['店舗BのBBSを新しいタブで開く', bbsUrl],
    ]) {
      const selector = `a[aria-label="${label}"]`;
      const link = page.querySelector<HTMLAnchorElement>(selector)!;
      expect(link.target).toBe('_blank');
      expect(link.relList.contains('noopener')).toBe(true);

      const tooltip = await loader.getHarness(MatTooltipHarness.with({ selector }));
      await tooltip.show();
      expect(await tooltip.getTooltipText()).toBe(url);
      await tooltip.hide();

      const click = new MouseEvent('click', { bubbles: true, cancelable: true });
      expect(link.dispatchEvent(click)).toBe(true);
    }
    expect(open).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('sends edited store fields and passes reloaded values back to the edit dialog', () => {
    const { page, fixture, http, toasts } = mount();
    const store = {
      id: 'store-a',
      name: '既存店舗',
      locationId: null,
      hpHomeUrl: 'https://example.com',
      hpBbsUrl: 'https://example.com/bbs',
      postType: 'INDIVIDUAL',
      createdAt: fixtureTimestamp,
      updatedAt: fixtureTimestamp,
    };
    const places = [region, prefecture, district];
    http.expectOne(storesUrl).flush([store]);
    http.expectOne(locationsUrl).flush(places);
    fixture.detectChanges();

    const body = {
      name: store.name,
      locationId: district.identifierId,
      hpHomeUrl: 'https://example.org',
      hpBbsUrl: '',
      postType: 'REPLY',
    };
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of(body),
    } as unknown as ReturnType<MatDialog['open']>);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    const editButton = page.querySelector<HTMLButtonElement>('button[aria-label="既存店舗を更新"]')!;
    expect(editButton.nextElementSibling?.getAttribute('aria-label')).toBe('既存店舗を削除');
    editButton.click();
    expect(navigate).not.toHaveBeenCalled();
    expect(open.mock.calls[0]?.[1]?.data).toMatchObject({
      store,
      locations: { districtPaths: new Map([[district.identifierId, ['関東', '東京都', '新宿']]]) },
    });
    const save = http.expectOne({ method: 'PUT', url: `${storesUrl}/${store.id}` });
    expect(save.request.body).toEqual(body);
    const updated = { ...store, ...body, hpBbsUrl: null };
    save.flush(updated);
    expect(toasts()).toEqual([['保存に成功しました', 'success-toast']]);
    http.expectOne(storesUrl).flush([updated]);
    http.expectOne(locationsUrl).flush(places);
    fixture.detectChanges();
    selectRegion(page, '関東');
    fixture.detectChanges();

    expect(Array.from(page.querySelectorAll('.store-place-name'), cell => cell.textContent?.trim())).toEqual([
      '東京都',
      '新宿',
    ]);
    open.mockReturnValueOnce({ afterClosed: () => of(undefined) } as unknown as ReturnType<MatDialog['open']>);
    page.querySelector<HTMLButtonElement>('button[aria-label="既存店舗を更新"]')!.click();
    expect(open.mock.calls[1]?.[1]?.data).toMatchObject({ store: updated });
  });

  it('opens the delete confirmation from the trash button and reloads after deletion', () => {
    const { page, fixture, http, toasts } = mount();
    const store = {
      id: 'store-a',
      name: '既存店舗',
      createdAt: fixtureTimestamp,
      updatedAt: fixtureTimestamp,
    };
    http.expectOne(storesUrl).flush([store]);
    http.expectOne(locationsUrl).flush([]);
    fixture.detectChanges();

    const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of(true),
    } as unknown as ReturnType<MatDialog['open']>);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    page.querySelector<HTMLButtonElement>('button[aria-label="既存店舗を削除"]')!.click();
    expect(navigate).not.toHaveBeenCalled();

    expect(open).toHaveBeenCalledExactlyOnceWith(
      DeleteConfirmationDialogComponent,
      expect.objectContaining({
        data: { title: '店舗を削除', name: store.name, description: 'この店舗のBBS解析結果も削除されます。' },
      }),
    );
    http.expectOne({ method: 'DELETE', url: `${storesUrl}/${store.id}` }).flush(null);
    expect(toasts()).toEqual([['削除に成功しました', 'success-toast']]);
    http.expectOne({ method: 'GET', url: storesUrl }).flush([]);
    http.expectOne(locationsUrl).flush([]);
    fixture.detectChanges();

    expect(page.textContent).toContain('登録済みの関西の店舗はありません。');
  });
});
