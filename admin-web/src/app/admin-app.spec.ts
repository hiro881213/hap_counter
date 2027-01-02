import { mdiAccountQuestion, mdiFaceMan, mdiFaceWoman, mdiHeart } from '@mdi/js';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDatepickerToggleHarness } from '@angular/material/datepicker/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuHarness } from '@angular/material/menu/testing';
import { MatRadioButtonHarness, MatRadioGroupHarness } from '@angular/material/radio/testing';
import { MatSnackBarHarness } from '@angular/material/snack-bar/testing';
import { MatTooltipHarness } from '@angular/material/tooltip/testing';
import { provideRouter, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminAppComponent } from './admin-app';
import { adminRoutes } from './admin.routes';
import { spyOnToasts } from './testing/toast';
import { happingBarsUrl, type HappingBar } from './pages/store-list/store-record';

const bbsProgressDialog = '[role="dialog"][aria-labelledby="bbs-analysis-progress-label"]';

describe('AdminAppComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter(adminRoutes), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  const bulkSaveButton = (page: HTMLElement) => page.querySelector<HTMLButtonElement>('.post-save button')!;

  function visitSummaryRequest(id = 'store-a') {
    return TestBed.inject(HttpTestingController).expectOne(req => req.url === `${happingBarsUrl}/${id}/visit-summary`);
  }

  // 一覧と同じ日付で同時に取得する集計には0人を返す。
  function postsRequest(id = 'store-a') {
    const posts = TestBed.inject(HttpTestingController).expectOne(req => req.url === `${happingBarsUrl}/${id}/posts`);
    const summary = visitSummaryRequest(id);
    expect(summary.request.params.get('date')).toBe(posts.request.params.get('date'));
    summary.flush({ maleCount: 0, femaleCount: 0, unknownGenderCount: 0 });
    return posts;
  }

  // 人数解析は店舗を区別せず、BBS解析の後に実行する。
  function visitorsRequest() {
    const run = TestBed.inject(HttpTestingController).expectOne('/batch-api/analyze-visitors');
    expect(run.request.method).toBe('POST');
    expect(run.request.body).toEqual({});
    return run;
  }

  function loadDetailData(id: string) {
    const posts = postsRequest(id);
    posts.flush([]);
    TestBed.inject(HttpTestingController)
      .expectOne(`${happingBarsUrl}/${id}/excluded-authors`)
      .flush({ selected: [], candidates: [] });
    return posts.request.params;
  }

  // HTMLを一度も取得していない間は、表示用のエディターを読み込まない。
  async function expectEmptyHtml(page: HTMLElement) {
    await expect
      .poll(() => page.querySelector('.html-placeholder p, .cm-placeholder')?.textContent)
      .toBe('表示できるHTMLがありません');
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  /** 管理ホームが開いたときに取得する件数と人数に応答する。 */
  function flushHome() {
    const http = TestBed.inject(HttpTestingController);
    for (const path of ['happing-bars', 'locations', 'visit-summaries', 'analysis-error-posts']) {
      http.expectOne(request => request.url === `/api/admin/${path}`).flush([]);
    }
  }

  it('navigates from home to the store list and omits the current page from the menu', async () => {
    const fixture = TestBed.createComponent(AdminAppComponent);
    fixture.detectChanges();

    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    flushHome();
    fixture.detectChanges();
    expect(fixture.nativeElement.classList).not.toContain('fit-viewport');
    const menu = await TestbedHarnessEnvironment.loader(fixture).getHarness(MatMenuHarness);
    await menu.open();
    expect(await menu.getItems({ text: /管理ホーム/ })).toHaveLength(0);
    await menu.clickItem({ text: /店舗一覧/ });

    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/api/admin/happing-bars').flush([]);
    http.expectOne('/api/admin/locations').flush([]);
    fixture.detectChanges();

    expect(router.url).toBe('/stores');
    expect(fixture.nativeElement.querySelector('main h1').textContent.trim()).toBe('店舗一覧');
    // 店舗一覧は画面の高さに収め、一覧だけをスクロールさせる。
    expect(fixture.nativeElement.classList).toContain('fit-viewport');
    expect(fixture.nativeElement.querySelector('app-admin-list').classList).toContain('scroll-body');
    await menu.open();
    expect(await menu.getItems({ text: /店舗一覧/ })).toHaveLength(0);
    expect(await menu.getItems({ text: /管理ホーム/ })).toHaveLength(1);
  });

  it.each([
    ['解析エラー投稿一覧', '/analysis-error-posts', ['/api/admin/analysis-error-posts', '/api/admin/locations']],
    [
      '店舗別人数集計',
      '/store-visitor-summary',
      ['/api/admin/happing-bars', '/api/admin/locations', '/api/admin/visit-summaries'],
    ],
    ['DBテーブル管理', '/db-tables', ['/api/admin/db-tables']],
  ])('navigates to %s from the menu and omits it while open', async (title, url, requests) => {
    const fixture = TestBed.createComponent(AdminAppComponent);
    fixture.detectChanges();

    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    flushHome();
    fixture.detectChanges();
    const menu = await TestbedHarnessEnvironment.loader(fixture).getHarness(MatMenuHarness);
    await menu.open();
    await menu.clickItem({ text: title });
    const http = TestBed.inject(HttpTestingController);
    for (const requestUrl of requests) http.expectOne(request => request.url === requestUrl).flush([]);
    fixture.detectChanges();

    expect(router.url).toBe(url);
    expect(fixture.nativeElement.querySelector('main h1').textContent.trim()).toBe(title);
    await menu.open();
    expect(await menu.getItems({ text: title })).toHaveLength(0);
    expect(await menu.getItems({ text: '管理ホーム' })).toHaveLength(1);
  });

  it('opens the store visitor summary from the home card', async () => {
    const fixture = TestBed.createComponent(AdminAppComponent);
    fixture.detectChanges();

    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    flushHome();
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    page.querySelector<HTMLAnchorElement>('nav a[href="/store-visitor-summary"]')!.click();

    await expect.poll(() => router.url).toBe('/store-visitor-summary');
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/api/admin/happing-bars').flush([]);
    http.expectOne('/api/admin/locations').flush([]);
    http.expectOne(request => request.url === '/api/admin/visit-summaries').flush([]);
    expect(page.querySelector('main h1')?.textContent).toBe('店舗別人数集計');
    // 日付の見出しを残せるよう、画面の高さに収めて一覧だけをスクロールさせる。
    expect(page.classList).toContain('fit-viewport');
    expect(page.querySelector('app-admin-list')?.classList).toContain('scroll-body');
  });

  it('店舗別人数集計の詳細アイコンから店舗来店人数詳細へ遷移し、戻るリンクで集計に戻る', async () => {
    const fixture = TestBed.createComponent(AdminAppComponent);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    const router = TestBed.inject(Router);
    const http = TestBed.inject(HttpTestingController);
    const loadSummary = () => {
      fixture.detectChanges();
      http.expectOne('/api/admin/happing-bars').flush([{ id: 'store-a', name: '店舗A' }]);
      http.expectOne('/api/admin/locations').flush([]);
      http.expectOne(request => request.url === '/api/admin/visit-summaries').flush([]);
      fixture.detectChanges();
    };

    await router.navigateByUrl('/store-visitor-summary');
    loadSummary();
    page.querySelector<HTMLAnchorElement>('a[aria-label="店舗Aの詳細を表示"]')!.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(router.url).toBe('/store-visitor-summary/store-a');
    expect(document.title).toBe('店舗来店人数詳細 | hap_counter 管理');
    expect(page.querySelector('main h1')?.textContent).toBe('店舗来店人数詳細');
    // 見出しと概要を残せるよう、画面の高さに収めて来店者一覧だけをスクロールさせる。
    expect(page.classList).toContain('fit-viewport');
    expect(page.querySelector('.navigation-trigger')).toBeNull();
    expect(page.querySelector('main [role="status"]')?.textContent).toBe('店舗情報を読み込んでいます。');
    http.expectOne('/api/admin/happing-bars').flush([
      { id: 'store-b', name: '店舗B' },
      { id: 'store-a', name: '店舗A' },
    ]);
    fixture.detectChanges();
    expect(page.querySelector('main > h2.store-name')?.textContent).toBe('店舗A');
    expect(page.querySelector('main [role="status"]')?.textContent).toBe('来店者を読み込んでいます。');
    http.expectOne('/api/admin/happing-bars/store-a/visitors').flush([
      { authorName: '新規', authorType: 'CAPPLE', visitDates: ['2026-12-22'] },
      { authorName: '常連', authorType: 'MAN', visitDates: ['2026-12-21'] },
      { authorName: '常連', authorType: 'WOMAN', visitDates: ['2026-12-20', '2026-12-01'] },
    ]);
    fixture.detectChanges();
    expect(page.querySelector('main [role="status"]')).toBeNull();
    expect(page.querySelector('.visitor-list-header')?.textContent?.trim()).toBe('来店者一覧3人');
    expect(Array.from(page.querySelectorAll('.visitor-list thead th'), cell => cell.textContent)).toEqual([
      '来店者名',
      '来店日数',
      '来店年月日',
    ]);
    const visitors = Array.from(page.querySelectorAll('.visitor-list tbody tr'), row => [
      row.querySelector('th')?.textContent?.trim(),
      row.querySelector('th svg')?.getAttribute('aria-label'),
      row.querySelector('td.visitor-days')?.textContent?.trim(),
      Array.from(row.querySelectorAll('.visit-dates > li'), label => label.textContent),
    ]);
    expect(visitors).toEqual([
      ['新規', 'カップル', '1日', ['2026/12/22(火)']],
      ['常連', '男性', '1日', ['2026/12/21(月)']],
      ['常連', '女性', '2日', ['2026/12/20(日)', '12/01(火)']],
    ]);

    page.querySelector<HTMLAnchorElement>('main .page-header a[aria-label="店舗別人数集計に戻る"]')!.click();
    await fixture.whenStable();
    loadSummary();
    expect(router.url).toBe('/store-visitor-summary');
    expect(page.querySelector('main h1')?.textContent).toBe('店舗別人数集計');
  });

  it.each([
    ['店舗がない', '店舗が見つかりません。'],
    ['取得に失敗した', '店舗情報を取得できませんでした。'],
  ])('店舗来店人数詳細を直接開き、%sときは店舗名の代わりに知らせる', async (scenario, message) => {
    const fixture = TestBed.createComponent(AdminAppComponent);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    await TestBed.inject(Router).navigateByUrl('/store-visitor-summary/store-a');
    fixture.detectChanges();

    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/api/admin/happing-bars/store-a/visitors').flush(null, { status: 404, statusText: 'Not Found' });
    const request = http.expectOne('/api/admin/happing-bars');
    if (scenario === '取得に失敗した') request.flush(null, { status: 500, statusText: 'Internal Server Error' });
    else request.flush([{ id: 'store-b', name: '店舗B' }]);
    fixture.detectChanges();

    expect(page.querySelector('main [role="status"]')?.textContent).toBe(message);
    expect(page.querySelector('main h2')).toBeNull();
  });

  it.each([
    ['来店者がいない', '[role="status"]', '表示できる来店者がいません。'],
    ['取得に失敗した', '[role="alert"]', '来店者一覧を取得できませんでした。'],
  ])('店舗来店人数詳細で%sときは、来店者一覧の代わりに知らせる', async (scenario, selector, message) => {
    const fixture = TestBed.createComponent(AdminAppComponent);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    await TestBed.inject(Router).navigateByUrl('/store-visitor-summary/store-a');
    fixture.detectChanges();

    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/api/admin/happing-bars').flush([{ id: 'store-a', name: '店舗A' }]);
    const request = http.expectOne('/api/admin/happing-bars/store-a/visitors');
    if (scenario === '取得に失敗した') request.flush(null, { status: 500, statusText: 'Internal Server Error' });
    else request.flush([]);
    fixture.detectChanges();

    expect(page.querySelector('h2.store-name')?.textContent).toBe('店舗A');
    expect(page.querySelector(`.visitor-list ${selector}`)?.textContent).toBe(message);
    expect(page.querySelector('.visitor-list table')).toBeNull();
  });

  it.each(['row', 'store name link'])('opens the selected store’s BBS detail from the %s', async entry => {
    const fixture = TestBed.createComponent(AdminAppComponent);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    const router = TestBed.inject(Router);
    const http = TestBed.inject(HttpTestingController);
    const stores = [
      { id: 'store-a', name: '店舗A' },
      { id: 'store-b', name: '店舗B', hpBbsUrl: 'https://example.org/bbs', bbsAnalysisEnabled: true },
    ];

    await router.navigateByUrl('/stores');
    fixture.detectChanges();
    http.expectOne('/api/admin/happing-bars').flush(stores);
    http.expectOne('/api/admin/locations').flush([]);
    fixture.detectChanges();

    // BBS解析が有効な店舗は一覧の先頭に並ぶ。
    const row = page.querySelectorAll<HTMLTableRowElement>('tbody tr')[0];
    const nameLink = row.querySelector<HTMLAnchorElement>('a.store-detail-link')!;
    expect(nameLink.getAttribute('href')).toBe('/stores/store-b/bbs-analysis');
    (entry === 'row' ? row.cells[1] : nameLink).click();
    await fixture.whenStable();
    fixture.detectChanges();
    http.expectOne('/api/admin/happing-bars').flush(stores);
    fixture.detectChanges();
    loadDetailData('store-b');
    fixture.detectChanges();

    expect(router.url).toBe('/stores/store-b/bbs-analysis');
    expect(page.querySelector('.navigation-trigger')).toBeNull();
    const backLink = page.querySelector<HTMLAnchorElement>('main .page-header a[aria-label="店舗一覧に戻る"]')!;
    expect(backLink.querySelector('svg')).not.toBeNull();
    expect(backLink.textContent?.trim()).toBe('');
    expect(backLink.nextElementSibling?.textContent).toBe('店舗BBS解析詳細');
    expect(page.querySelector('main > h2.store-name')?.textContent).toBe('店舗B');
    const panels = page.querySelectorAll('main > section');
    expect(Array.from(panels, panel => panel.querySelector('h3')?.textContent)).toEqual([
      'BBS解析設定・実行',
      '投稿内容リスト',
    ]);
    expect(panels[1].textContent).toContain('表示できる投稿がありません。');
    expect(page.querySelector('main')?.textContent).not.toContain(stores[1].hpBbsUrl);

    backLink.click();
    await fixture.whenStable();
    fixture.detectChanges();
    http.expectOne('/api/admin/happing-bars').flush(stores);
    http.expectOne('/api/admin/locations').flush([]);
    fixture.detectChanges();

    expect(router.url).toBe('/stores');
    expect(page.querySelector('main h1')?.textContent).toBe('店舗一覧');
    expect(page.querySelector('.navigation-trigger')).not.toBeNull();
  });

  it('手動解析後に登録した投稿を日本時間で表示し、本文をHTMLとして解釈しない', async () => {
    const stores = [{ id: 'store-a', name: '店舗A' }];
    const { fixture, http, page, button } = await openBbsDetail(stores);
    button.click();
    http.expectOne('/batch-api/analyze-bbs').flush({ html: '' });
    visitorsRequest().flush(null);
    http.expectOne(happingBarsUrl).flush(stores);
    postsRequest().flush([
      {
        id: 'post-a',
        internalNo: '9999999999999999',
        title: '予定',
        authorName: '常連',
        content: 'こんにちは\n<b>行きます</b>',
        createdAt: '2026-12-02T01:00:00Z',
        postedAt: '2026-12-01T15:00:00Z',
      },
      {
        id: 'post-b',
        internalNo: '2',
        title: '無題',
        authorName: '投稿者',
        content: 'こんにちは',
        createdAt: '2026-12-02T01:00:00Z',
      },
    ]);
    fixture.detectChanges();
    const post = page.querySelector('.post')!;
    const meta = post.querySelector('.post-meta')!;
    expect(meta.querySelector('strong')?.textContent).toBe('常連');
    expect(meta.querySelector('time')?.textContent).toBe('2026/12/02 00:00:00');
    expect(meta.textContent).toContain('No.9999999999999999');
    expect(page.querySelectorAll('.post-meta')[1].textContent).toContain('投稿日時不明');
    expect(page.querySelector('.post-thread')?.textContent).not.toContain('10:00:00');
    expect(post.querySelector('.post-bubble h4')?.textContent).toBe('予定');
    expect(post.querySelector('.post-bubble .post-content')?.textContent).toBe('こんにちは\n<b>行きます</b>');
    expect(post.querySelector('b')).toBeNull();
  });

  it('先頭の投稿を削除しても残った投稿の来店日と人数を保持し、再表示で初期化する', async () => {
    const { fixture, page, http, url, mark, respond, deletion, show, posts } = await openPostList();
    expect(page.querySelectorAll('.post-author-actions > .post-avatar + [appListDelete]')).toHaveLength(2);
    expect(page.querySelectorAll('.post-bubble + .visit-controls > .visit-date + app-visit-counts')).toHaveLength(2);
    expect(page.querySelector('.visit-controls > button')).toBeNull();
    expect(bulkSaveButton(page).textContent?.trim()).toBe('一括保存');
    expect(bulkSaveButton(page).disabled).toBe(true);
    const dates = page.querySelectorAll<HTMLInputElement>('.visit-date input');
    const [, toggle] = await TestbedHarnessEnvironment.loader(fixture).getAllHarnesses(
      MatDatepickerToggleHarness.with({ ancestor: '.visit-date' }),
    );
    await toggle.openCalendar();
    await (await toggle.getCalendar()).selectCell({ text: '1日' });
    await expect.poll(() => toggle.isCalendarOpen()).toBe(false);
    expect(dates[1].value).toMatch(/\/1$/);
    expect(dates[0].value).toBe('');
    const selected = dates[1].value;
    page.querySelectorAll<HTMLButtonElement>('button[aria-label="女性を1人増やす"]')[1].click();
    // 一括保存でほかの投稿の来店情報の保存に失敗しても、入力した内容を残す。
    mark(1);
    await respond('OK', { registrations: 1 });
    deletion('post-a').flush(null, { status: 204, statusText: 'No Content' });
    http.expectOne(`${url}/post-b/visits`).flush(null, { status: 500, statusText: 'Server Error' });
    visitSummaryRequest().flush({ maleCount: 0, femaleCount: 0, unknownGenderCount: 0 });
    fixture.detectChanges();
    const date = () => page.querySelector<HTMLInputElement>('.visit-date input')!.value;
    const women = () => page.querySelector('output[aria-label="女性の人数"]')!.textContent;
    expect(date()).toBe(selected);
    expect(women()).toBe('1');
    show.click();
    fixture.detectChanges();
    postsRequest().flush(posts.slice(1));
    fixture.detectChanges();
    expect(date()).toBe('');
    expect(women()).toBe('0');
  });

  it('来店日と人数を保存し、失敗時の再試行と再表示ができる', async () => {
    const { fixture, page, http, url, show, posts } = await openPostList();
    const save = bulkSaveButton(page);
    const [toggle] = await TestbedHarnessEnvironment.loader(fixture).getAllHarnesses(
      MatDatepickerToggleHarness.with({ ancestor: '.visit-date' }),
    );
    await toggle.openCalendar();
    await (await toggle.getCalendar()).selectCell({ text: '1日' });
    await expect.poll(() => toggle.isCalendarOpen()).toBe(false);
    const date = () => page.querySelector<HTMLInputElement>('.visit-date input')!.value;
    const selected = date();
    const [year, month] = selected.split('/');
    const visit = {
      visitDate: year + '-' + month.padStart(2, '0') + '-01',
      maleCount: 1,
      femaleCount: 2,
      unknownGenderCount: 1,
    };
    for (const label of ['男性', '女性', '女性', '不明']) {
      page.querySelector<HTMLButtonElement>(`button[aria-label="${label}を1人増やす"]`)!.click();
    }
    fixture.detectChanges();
    const request = () => http.expectOne({ method: 'PUT', url: url + '/post-a/visits' });
    const toasts = () => TestbedHarnessEnvironment.documentRootLoader(fixture).getAllHarnesses(MatSnackBarHarness);
    const summary = () => Array.from(page.querySelectorAll('app-visit-summary dd'), el => el.textContent);
    save.click();
    fixture.detectChanges();
    expect(save.disabled).toBe(true);
    expect(show.disabled).toBe(true);
    expect(page.querySelector<HTMLButtonElement>('.manual-run-button')!.disabled).toBe(true);
    expect(page.querySelector<HTMLButtonElement>('.post [appListDelete]')!.disabled).toBe(true);
    request().flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(show.disabled).toBe(false);
    expect(page.querySelector('.visit-controls [role="alert"]')).toBeTruthy();
    const [failureToast] = await toasts();
    expect(await failureToast.getMessage()).toBe('保存に失敗しました');
    expect(await (await failureToast.host()).hasClass('error-toast')).toBe(true);
    save.click();
    const retry = request();
    expect(retry.request.body).toEqual(visit);
    retry.flush(null, { status: 204, statusText: 'No Content' });
    expect(summary()).toEqual(['0人', '0人', '0人', '0人']);
    visitSummaryRequest().flush(visit);
    fixture.detectChanges();
    expect(page.querySelector('.visit-controls [role="status"], .visit-controls [role="alert"]')).toBeNull();
    expect(summary()).toEqual(['4人', '1人', '2人', '1人']);
    const visibleToasts = await toasts();
    const toast = visibleToasts[visibleToasts.length - 1];
    expect(await toast.getMessage()).toBe('保存に成功しました');
    expect(await (await toast.host()).hasClass('success-toast')).toBe(true);
    expect(document.querySelector('.cdk-global-overlay-wrapper:has(mat-snack-bar-container)')).toHaveProperty(
      'style.alignItems',
      'flex-start',
    );
    show.click();
    fixture.detectChanges();
    postsRequest().flush([{ ...posts[0], visits: [visit] }, posts[1]]);
    fixture.detectChanges();
    expect(date()).toBe(selected);
    expect(Array.from(page.querySelectorAll('app-visit-counts output'), el => el.textContent)).toEqual([
      '1',
      '2',
      '1',
      '0',
      '0',
      '0',
    ]);
  });

  it('来店情報がないイベントへの返信は、イベントの来店日を来店年月日の初期値にする', async () => {
    const { fixture, page, http, url, show, posts } = await openPostList();
    const visit = { visitDate: '2026-12-01', maleCount: 1, femaleCount: 0, unknownGenderCount: 0 };
    show.click();
    fixture.detectChanges();
    postsRequest().flush([
      { ...posts[0], visits: [], eventDate: '2026-12-24' },
      { ...posts[0], id: 'saved', visits: [visit], eventDate: '2026-12-24' },
      { ...posts[0], id: 'normal', visits: [], eventDate: null },
    ]);
    fixture.detectChanges();
    // 保存済みの来店日はイベントの来店日より優先し、イベントへの返信でない投稿は未入力のままにする。
    const dates = Array.from(page.querySelectorAll<HTMLInputElement>('.visit-date input'), input => input.value);
    expect(dates).toEqual(['2026/12/24', '2026/12/1', '']);
    // 初期値のままの投稿は編集中として扱わない。
    expect(bulkSaveButton(page).disabled).toBe(true);

    page.querySelector<HTMLButtonElement>('button[aria-label="女性を1人増やす"]')!.click();
    fixture.detectChanges();
    bulkSaveButton(page).click();
    const request = http.expectOne({ method: 'PUT', url: url + '/post-a/visits' });
    const saved = { visitDate: '2026-12-24', maleCount: 0, femaleCount: 1, unknownGenderCount: 0 };
    expect(request.request.body).toEqual(saved);
    request.flush(null, { status: 204, statusText: 'No Content' });
    visitSummaryRequest().flush(saved);
  });

  it('保存済みの来店日を変更しても人数を保持して上書きする', async () => {
    const { fixture, page, http, url, show, posts } = await openPostList();
    const visit = { visitDate: '2026-12-01', maleCount: 2, femaleCount: 3, unknownGenderCount: 1 };
    show.click();
    fixture.detectChanges();
    postsRequest().flush([{ ...posts[0], visits: [visit] }]);
    fixture.detectChanges();
    const toggle = await TestbedHarnessEnvironment.loader(fixture).getHarness(
      MatDatepickerToggleHarness.with({ ancestor: '.visit-date' }),
    );
    await toggle.openCalendar();
    await (await toggle.getCalendar()).selectCell({ text: '2日' });
    await expect.poll(() => toggle.isCalendarOpen()).toBe(false);
    fixture.detectChanges();
    bulkSaveButton(page).click();
    const update = http.expectOne({ method: 'PUT', url: url + '/post-a/visits' });
    expect(update.request.body).toEqual({ ...visit, visitDate: '2026-12-02' });
    update.flush(null, { status: 204, statusText: 'No Content' });
    visitSummaryRequest().flush({ ...visit, maleCount: 0 });
  });

  it('投稿ごとに男性・女性・不明の人数を独立して増減し、連続操作でも0人を下回らない', async () => {
    const { fixture, page } = await openPostList();
    const counts = () => Array.from(page.querySelectorAll('app-visit-counts output'), el => el.textContent);
    const first = page.querySelector('app-visit-counts')!;
    expect(Array.from(first.querySelectorAll('path'), path => path.getAttribute('d'))).toEqual([
      mdiFaceMan,
      mdiFaceWoman,
      mdiAccountQuestion,
    ]);
    const change = (label: string) => first.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
    const minus = change('男性を1人減らす');
    expect(minus.disabled).toBe(true);
    for (const label of ['男性', '男性', '女性', '不明']) change(label + 'を1人増やす').click();
    fixture.detectChanges();
    expect(counts()).toEqual(['2', '1', '1', '0', '0', '0']);
    minus.click();
    minus.click();
    minus.click();
    fixture.detectChanges();
    expect(minus.disabled).toBe(true);
    expect(counts()).toEqual(['0', '1', '1', '0', '0', '0']);
  });

  it('投稿ごとに解析方法を表示し、来店情報の保存に成功したら手動に変える', async () => {
    const { fixture, page, http, url, show, posts } = await openPostList();
    const visits = [{ visitDate: '2026-12-01', maleCount: 1, femaleCount: 0, unknownGenderCount: 0 }];
    const labels = () => Array.from(page.querySelectorAll('.post-analysis'), el => el.textContent);
    expect(labels()).toEqual(['解析：未設定', '解析：未設定']);
    show.click();
    postsRequest().flush(
      ['AUTO_AI', 'MANUAL', 'ERROR', null, 'AUTO_RULE'].map((analysisStatus, id) => ({
        ...posts[0],
        id: String(id),
        analysisStatus,
        visits,
      })),
    );
    fixture.detectChanges();
    expect(labels()).toEqual(['解析：AI', '解析：手動', '解析：エラー', '解析：未設定', '解析：自動']);

    page.querySelectorAll<HTMLButtonElement>('button[aria-label="女性を1人増やす"]')[3].click();
    fixture.detectChanges();
    bulkSaveButton(page).click();
    http.expectOne(url + '/3/visits').flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(labels()[3]).toBe('解析：未設定');
    bulkSaveButton(page).click();
    http.expectOne(url + '/3/visits').flush(null, { status: 204, statusText: 'No Content' });
    visitSummaryRequest().flush(visits[0]);
    fixture.detectChanges();
    expect(labels()).toEqual(['解析：AI', '解析：手動', '解析：エラー', '解析：手動', '解析：自動']);
  });

  it('編集した投稿だけを一括保存し、失敗した投稿だけをやり直せる', async () => {
    const toasts = spyOnToasts();
    const { fixture, page, http, url, show, posts } = await openPostList();
    const visit = { visitDate: '2026-12-01', maleCount: 1, femaleCount: 0, unknownGenderCount: 0 };
    show.click();
    fixture.detectChanges();
    postsRequest().flush([
      ...['a', 'b', 'c'].map(id => ({ ...posts[0], id, internalNo: id, visits: [visit] })),
      { ...posts[0], id: 'no-date', internalNo: 'no-date', visits: [] },
    ]);
    fixture.detectChanges();
    const add = (index: number) => {
      page.querySelectorAll<HTMLButtonElement>('button[aria-label="女性を1人増やす"]')[index].click();
      fixture.detectChanges();
    };
    const save = bulkSaveButton(page);
    const edited = () => page.querySelector('.post-edited')?.textContent.trim();
    const put = (id: string) => http.expectOne({ method: 'PUT', url: `${url}/${id}/visits` });
    const noContent = { status: 204, statusText: 'No Content' };
    const saved = { ...visit, femaleCount: 1 };

    // 来店年月日が未入力の投稿だけでは保存できず、理由を投稿に表示する。
    add(3);
    expect(edited()).toBe('編集中 1件');
    expect(save.disabled).toBe(true);
    expect(page.querySelector('.visit-controls [role="alert"]')?.textContent).toContain('来店年月日を選択');

    add(0);
    add(1);
    add(2);
    expect(edited()).toBe('編集中 4件');
    page.querySelector<HTMLButtonElement>('button[aria-label="投稿No.cの編集を取り消す"]')!.click();
    fixture.detectChanges();
    expect(edited()).toBe('編集中 3件');
    expect(page.querySelector('button[aria-label="投稿No.cを削除"]')).not.toBeNull();

    save.click();
    fixture.detectChanges();
    http.expectNone(`${url}/c/visits`);
    http.expectNone(`${url}/no-date/visits`);
    expect(save.disabled).toBe(true);
    const [first, second] = [put('a'), put('b')];
    expect([first.request.body, second.request.body]).toEqual([saved, saved]);
    first.flush(null, noContent);
    expect(toasts()).toEqual([]);
    second.flush(null, { status: 500, statusText: 'Server Error' });
    visitSummaryRequest().flush(saved);
    fixture.detectChanges();
    expect(toasts()).toEqual([['保存に失敗しました', 'error-toast']]);
    expect(edited()).toBe('編集中 2件');

    save.click();
    http.expectNone(`${url}/a/visits`);
    put('b').flush(null, noContent);
    visitSummaryRequest().flush(saved);
    fixture.detectChanges();
    expect(toasts().at(-1)).toEqual(['保存に成功しました', 'success-toast']);
    expect(edited()).toBe('編集中 1件');
    expect(save.disabled).toBe(true);
  });

  it('一括保存は投稿があるときだけ投稿一覧のすぐ上に表示し、投稿の削除中とBBS解析中は押せない', async () => {
    const { fixture, page, http, url, button, show, mark, respond, deletion } = await openPostList();
    const visit = { visitDate: '2026-12-01', maleCount: 1, femaleCount: 0, unknownGenderCount: 0 };
    const posts = ['1', '2'].map(internalNo => ({
      id: 'post-' + internalNo,
      internalNo,
      authorName: '常連',
      title: ['', '予定'][Number(internalNo) - 1],
      content: '本文',
      visits: [visit],
    }));
    const display = (items: object[]) => {
      show.click();
      fixture.detectChanges();
      postsRequest().flush(items);
      fixture.detectChanges();
    };
    display([]);
    expect(page.querySelector('.post-save')).toBeNull();

    display(posts);
    expect(page.querySelector('.post-save + .post-thread')).not.toBeNull();
    expect(page.querySelector('.post-pending')?.textContent.trim()).toBe('編集中・削除設定の投稿はありません');
    page.querySelector<HTMLButtonElement>('button[aria-label="女性を1人増やす"]')!.click();
    fixture.detectChanges();
    expect(bulkSaveButton(page).disabled).toBe(false);

    mark(2);
    await respond('OK', { registrations: 1 });
    http.expectOne(`${url}/post-1/visits`).flush(null, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(bulkSaveButton(page).disabled).toBe(true);
    deletion('post-2').flush(null, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(bulkSaveButton(page).disabled).toBe(false);

    button.click();
    fixture.detectChanges();
    expect(bulkSaveButton(page).disabled).toBe(true);
    http.expectOne('/batch-api/analyze-bbs').flush(null, { status: 204, statusText: 'No Content' });
    visitorsRequest().flush(null);
    postsRequest().flush(posts);
    http.expectOne(happingBarsUrl).flush([{ id: 'store-a', name: '店舗A', hasBbsPosts: true }]);
  });

  it('一括保存の途中で画面を離れても、残りの保存と削除を続けて結果を知らせる', async () => {
    const toasts = spyOnToasts();
    const { fixture, page, http, url, router, show, posts, mark, respond, deletion } = await openPostList();
    const visit = { visitDate: '2026-12-01', maleCount: 1, femaleCount: 0, unknownGenderCount: 0 };
    show.click();
    fixture.detectChanges();
    postsRequest().flush(posts.map(post => ({ ...post, visits: [visit] })));
    fixture.detectChanges();
    page.querySelector<HTMLButtonElement>('button[aria-label="女性を1人増やす"]')!.click();
    mark(2);
    await respond('OK', { registrations: 1 });

    await router.navigateByUrl('/stores');
    fixture.detectChanges();
    http.expectOne(happingBarsUrl).flush([]);
    http.expectOne('/api/admin/locations').flush([]);
    for (const request of [http.expectOne(`${url}/post-a/visits`), deletion('post-b')]) {
      expect(request.cancelled).toBe(false);
      request.flush(null, { status: 204, statusText: 'No Content' });
    }
    expect(toasts()).toEqual([['保存に成功しました', 'success-toast']]);
  });

  it('来店年月日が未入力の投稿は保存せずに削除だけを行い、表示し直すと削除設定を外す', async () => {
    const { fixture, page, http, show, posts, mark, respond, deletion } = await openPostList();
    page.querySelector<HTMLButtonElement>('button[aria-label="女性を1人増やす"]')!.click();
    mark(2);
    // 保存しない投稿は、確認の登録件数に含めない。
    await respond('OK');
    http.expectNone(req => req.method === 'PUT');
    deletion('post-b').flush(null, { status: 204, statusText: 'No Content' });
    visitSummaryRequest().flush({ maleCount: 0, femaleCount: 0, unknownGenderCount: 0 });
    fixture.detectChanges();
    expect(page.querySelector('.post-edited')?.textContent).toBe('編集中 1件');

    page.querySelector<HTMLButtonElement>('button[aria-label="投稿No.1の編集を取り消す"]')!.click();
    fixture.detectChanges();
    mark(1);
    show.click();
    fixture.detectChanges();
    postsRequest().flush(posts);
    fixture.detectChanges();
    expect(page.querySelectorAll('.post')).toHaveLength(2);
    expect(page.querySelector('.post-deleted')).toBeNull();
    expect(bulkSaveButton(page).disabled).toBe(true);
  });

  it('投稿者タイプごとにアイコンとラベルを表示する', async () => {
    const { fixture, page } = await openBbsDetail([{ id: 'store-a', name: '店舗A' }]);
    page.querySelector<HTMLButtonElement>('.post-filter button[mat-flat-button]')!.click();
    postsRequest().flush(
      ['MAN', 'WOMAN', 'CAPPLE', 'OTHER'].map((authorType, id) => ({
        id: String(id),
        internalNo: String(id),
        authorType,
        authorName: '投稿者',
        title: '予定',
        content: '本文',
        createdAt: '2026-12-01T15:00:00Z',
      })),
    );
    fixture.detectChanges();
    const icons = Array.from(page.querySelectorAll('.post-avatar'));
    const labels = ['男性', '女性', 'カップル', '謎の人'];
    expect(icons.map(icon => icon.getAttribute('aria-label'))).toEqual(labels);
    const tooltips = await TestbedHarnessEnvironment.loader(fixture).getAllHarnesses(
      MatTooltipHarness.with({ selector: '.post-avatar' }),
    );
    expect(tooltips).toHaveLength(labels.length);
    for (const [index, tooltip] of tooltips.entries()) {
      await tooltip.show();
      expect(await tooltip.getTooltipText()).toBe(labels[index]);
      await tooltip.hide();
    }
    expect(icons.map(icon => Array.from(icon.querySelectorAll('path'), path => path.getAttribute('d')))).toEqual([
      [mdiFaceMan],
      [mdiFaceWoman],
      [mdiFaceMan, mdiFaceWoman, mdiHeart],
      [mdiAccountQuestion],
    ]);
  });

  it('検索する日付の種類にかかわらず、表示中の日付を来店日として集計し、失敗時は表示ボタンで再試行できる', async () => {
    const { fixture, page, http, initialSearch } = await openBbsDetail([{ id: 'store-a', name: '店舗A' }]);
    const show = page.querySelector<HTMLButtonElement>('.post-filter button[mat-flat-button]')!;
    const radio = await TestbedHarnessEnvironment.loader(fixture).getHarness(
      MatRadioGroupHarness.with({ selector: '.post-date-type' }),
    );
    const date = initialSearch.get('date')!;
    const area = () => page.querySelector('.post-filter + app-visit-summary')!;
    for (const label of ['投稿日付', '来店日付']) {
      await radio.checkRadioButton({ label });
      show.click();
      const failed = visitSummaryRequest();
      expect(failed.request.params.get('date')).toBe(date);
      failed.flush(null, { status: 500, statusText: 'Server Error' });
      http.expectOne(req => req.url.endsWith('/posts')).flush([]);
      fixture.detectChanges();
      expect(area().querySelector('[role="alert"]')?.textContent).toContain('来店者を集計できませんでした');

      show.click();
      visitSummaryRequest().flush({ visitDate: date, maleCount: 3, femaleCount: 5, unknownGenderCount: 1 });
      http.expectOne(req => req.url.endsWith('/posts')).flush([]);
      fixture.detectChanges();
      expect(area().querySelector('[role="alert"]')).toBeNull();
      expect(area().querySelector('time')?.textContent).toBe(date.replaceAll('-', '/'));
      expect(Array.from(area().querySelectorAll('dd'), el => el.textContent)).toEqual(['9人', '3人', '5人', '1人']);
    }
  });

  const rangeRadio = (fixture: ComponentFixture<unknown>) =>
    TestbedHarnessEnvironment.loader(fixture).getHarness(MatRadioGroupHarness.with({ selector: '.analysis-range' }));

  const postNoRadio = (fixture: ComponentFixture<unknown>) =>
    TestbedHarnessEnvironment.loader(fixture).getHarness(
      MatRadioButtonHarness.with({ label: '投稿Noまで繰り返し解析' }),
    );

  async function openPostList() {
    const detail = await openBbsDetail([{ id: 'store-a', name: '店舗A', hasBbsPosts: true }]);
    const { fixture, page, http } = detail;
    const show = page.querySelector<HTMLButtonElement>('.post-filter button[mat-flat-button]')!;
    show.click();
    const posts = ['a', 'b'].map((key, index) => ({
      id: 'post-' + key,
      internalNo: String(index + 1),
      authorName: '常連',
      title: ['', '予定'][index],
      content: '本文',
    }));
    postsRequest().flush(posts);
    fixture.detectChanges();

    const mark = (number: number) => {
      page.querySelector<HTMLButtonElement>(`button[aria-label="投稿No.${number}を削除"]`)!.click();
      fixture.detectChanges();
    };

    /** 一括保存を押し、削除の確認に答える。 */
    async function respond(label: string, { deletions = 1, registrations = 0 } = {}) {
      bulkSaveButton(page).click();
      await fixture.whenStable();
      const dialog = document.querySelector('app-delete-confirmation-dialog')!;
      expect(dialog.textContent).toContain(`削除設定した${deletions}件の投稿`);
      expect(dialog.textContent).toContain('来店情報も削除');
      expect(dialog.textContent.includes(`編集中の${registrations}件の投稿は、来店情報を登録します。`)).toBe(
        registrations > 0,
      );
      http.expectNone(req => req.method === 'DELETE' || req.method === 'PUT');
      const buttons = Array.from(dialog.querySelectorAll('button'));
      const closed = firstValueFrom(TestBed.inject(MatDialog).afterAllClosed);
      buttons.find(button => button.textContent.trim() === label)!.click();
      await closed;
      fixture.detectChanges();
    }

    const url = `${happingBarsUrl}/store-a/posts`;
    const deletion = (id: string) => http.expectOne({ method: 'DELETE', url: `${url}/${id}` });
    const progress = () => page.querySelector<HTMLElement>('.post-thread > mat-spinner');
    return { ...detail, show, posts, mark, respond, deletion, progress, url };
  }

  it('削除アイコンでは削除設定だけを行い、取り消すまで来店情報を入力できない', async () => {
    const { fixture, page, http, mark } = await openPostList();
    const post = page.querySelectorAll<HTMLElement>('.post')[1];
    const pending = () => page.querySelector('.post-pending')?.textContent.trim();
    const date = post.querySelector<HTMLInputElement>('.visit-date input')!;
    const counts = post.querySelector('app-visit-counts')!;
    mark(2);
    expect(document.querySelector('app-delete-confirmation-dialog')).toBeNull();
    http.expectNone(req => req.method === 'DELETE');
    expect(pending()).toBe('削除設定 1件');
    expect(post.classList).toContain('post-deleted');
    expect(getComputedStyle(post.querySelector('.post-content')!).textDecorationLine).toBe('line-through');
    expect(date.disabled).toBe(true);
    expect(counts.hasAttribute('inert')).toBe(true);
    expect(bulkSaveButton(page).disabled).toBe(false);

    post.querySelector<HTMLButtonElement>('button[aria-label="投稿No.2の削除を取り消す"]')!.click();
    fixture.detectChanges();
    expect(pending()).toBe('編集中・削除設定の投稿はありません');
    expect(post.classList).not.toContain('post-deleted');
    expect(date.disabled).toBe(false);
    expect(counts.hasAttribute('inert')).toBe(false);
    expect(post.querySelector('button[aria-label="投稿No.2を削除"]')).not.toBeNull();
    expect(bulkSaveButton(page).disabled).toBe(true);
  });

  it('一括保存の確認後だけ削除設定した投稿を削除し、失敗時は削除設定を残し、成功時は再取得せず対象だけを取り除く', async () => {
    const toasts = spyOnToasts();
    const { fixture, page, http, show, mark, respond, deletion, progress, url } = await openPostList();
    mark(2);
    await respond('キャンセル');
    http.expectNone(req => req.method === 'DELETE');
    expect(page.querySelectorAll('.post-deleted')).toHaveLength(1);
    await respond('OK');
    expect(progress()?.getAttribute('aria-label')).toBe('投稿を削除中');
    expect(page.querySelectorAll('.post .post-row-action:disabled')).toHaveLength(2);
    expect(bulkSaveButton(page).disabled).toBe(true);
    expect(show.disabled).toBe(true);
    expect(page.querySelector<HTMLButtonElement>('.manual-run-button')!.disabled).toBe(true);
    expect(page.querySelector('.post-count')?.textContent).toBe('2件');
    expect(toasts()).toEqual([]);
    deletion('post-b').flush(null, { status: 500, statusText: 'Error' });
    expect(toasts()).toEqual([['削除に失敗しました', 'error-toast']]);
    fixture.detectChanges();
    expect(progress()).toBeNull();
    expect(page.querySelector('.post-deleted [role="alert"]')?.textContent).toContain('削除できませんでした');
    expect(page.querySelectorAll('.post')).toHaveLength(2);
    await respond('OK');
    deletion('post-b').flush(null, { status: 204, statusText: 'No Content' });
    visitSummaryRequest().flush({ maleCount: 0, femaleCount: 0, unknownGenderCount: 0 });
    expect(toasts().at(-1)).toEqual(['削除に成功しました', 'success-toast']);
    http.expectNone(req => req.url === url);
    fixture.detectChanges();
    expect(page.querySelectorAll('.post')).toHaveLength(1);
    expect(page.querySelector('.post-count')?.textContent).toBe('1件');
    expect(page.querySelector('.post-meta')?.textContent).toContain('No.1');
    expect(progress()).toBeNull();
    expect(page.querySelector('.post-list [role="alert"]')).toBeNull();
  });

  it('編集と削除設定をまとめて保存し、失敗した投稿だけをやり直せる', async () => {
    const toasts = spyOnToasts();
    const { fixture, page, http, url, show, posts, mark, respond, deletion } = await openPostList();
    const visit = { visitDate: '2026-12-01', maleCount: 1, femaleCount: 0, unknownGenderCount: 0 };
    show.click();
    fixture.detectChanges();
    postsRequest().flush(
      [1, 2, 3].map(no => ({ ...posts[0], id: `post-${no}`, internalNo: String(no), visits: [visit] })),
    );
    fixture.detectChanges();
    page.querySelector<HTMLButtonElement>('button[aria-label="女性を1人増やす"]')!.click();
    fixture.detectChanges();
    mark(2);
    mark(3);
    expect(page.querySelector('.post-edited')?.textContent).toBe('編集中 1件');
    expect(page.querySelector('.post-deletions')?.textContent).toBe('削除設定 2件');

    await respond('OK', { deletions: 2, registrations: 1 });
    const saved = http.expectOne({ method: 'PUT', url: `${url}/post-1/visits` });
    expect(saved.request.body).toEqual({ ...visit, femaleCount: 1 });
    saved.flush(null, { status: 204, statusText: 'No Content' });
    deletion('post-2').flush(null, { status: 204, statusText: 'No Content' });
    expect(toasts()).toEqual([]);
    deletion('post-3').flush(null, { status: 500, statusText: 'Server Error' });
    visitSummaryRequest().flush(visit);
    fixture.detectChanges();
    expect(toasts()).toEqual([['保存に失敗しました', 'error-toast']]);
    expect(Array.from(page.querySelectorAll('.post-meta > span:last-child'), el => el.textContent)).toEqual([
      'No.1',
      'No.3',
    ]);
    expect(page.querySelector('.post-edited')).toBeNull();

    // 別の画面で削除済みの投稿も、削除できたものとして扱う。
    await respond('OK');
    http.expectNone(`${url}/post-1/visits`);
    deletion('post-3').flush(null, { status: 404, statusText: 'Not Found' });
    visitSummaryRequest().flush(visit);
    fixture.detectChanges();
    expect(toasts().at(-1)).toEqual(['削除に成功しました', 'success-toast']);
    expect(page.querySelectorAll('.post')).toHaveLength(1);
  });

  it('削除中はスクロールしても一覧の見えている部分の中央にスピナーを表示する', async () => {
    const { fixture, page, mark, respond, deletion, progress } = await openPostList();
    mark(2);
    await respond('OK');
    const thread = page.querySelector<HTMLElement>('.post-thread')!;
    const bounds = vi.spyOn(thread, 'getBoundingClientRect');
    for (const top of [-100, -500]) {
      bounds.mockReturnValue(new DOMRect(0, top, 400, window.innerHeight + 1000));
      window.dispatchEvent(new Event('scroll'));
      fixture.detectChanges();
      expect(progress()?.style.top).toBe(`${window.innerHeight / 2 - top}px`);
    }
    bounds.mockReturnValue(new DOMRect(0, 100, 400, 200));
    window.dispatchEvent(new Event('resize'));
    fixture.detectChanges();
    expect(progress()?.style.top).toBe('100px');
    bounds.mockRestore();
    deletion('post-b').flush(null);
    visitSummaryRequest().flush({ maleCount: 0, femaleCount: 0, unknownGenderCount: 0 });
  });

  it.each([
    ['残っていれば投稿Noまでの解析を選べる', true],
    ['残っていなければ投稿Noまでの解析を選べない', false],
  ])('一覧の投稿をすべて削除すると投稿は再取得せず0件を表示し、ほかの日の投稿が%s', async (_, hasBbsPosts) => {
    const { fixture, page, http, mark, respond, deletion, show, posts, progress } = await openPostList();
    const radio = await postNoRadio(fixture);
    expect(await radio.isChecked()).toBe(true);
    mark(1);
    mark(2);
    await respond('OK', { deletions: 2 });
    deletion('post-b').flush(null);
    fixture.detectChanges();
    http.expectNone(happingBarsUrl);
    deletion('post-a').flush(null);
    visitSummaryRequest().flush({ maleCount: 0, femaleCount: 0, unknownGenderCount: 0 });
    http.expectOne(happingBarsUrl).flush([{ id: 'store-a', name: '店舗A', hasBbsPosts }]);
    fixture.detectChanges();
    expect(await radio.isDisabled()).toBe(!hasBbsPosts);
    expect(await radio.isChecked()).toBe(hasBbsPosts);
    expect(!!page.querySelector('.analysis-date')).toBe(!hasBbsPosts);
    expect(progress()).toBeNull();
    expect(page.querySelector('.post-thread[role="status"]')?.textContent).toContain('表示できる投稿がありません');
    show.click();
    postsRequest().flush(posts);
    fixture.detectChanges();
    expect(page.querySelectorAll('.post')).toHaveLength(2);
  });

  it('投稿の取得失敗と0件を区別し、表示ボタンで再試行できる', async () => {
    const { fixture, page } = await openBbsDetail([{ id: 'store-a', name: '店舗A' }]);
    const show = page.querySelector<HTMLButtonElement>('.post-filter button[mat-flat-button]')!;
    show.click();
    fixture.detectChanges();
    expect(page.querySelector('.post-thread > mat-spinner')?.getAttribute('aria-label')).toBe('投稿を読み込み中');
    postsRequest().flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(page.querySelector('.post-list [role="alert"]')?.textContent).toContain('投稿を取得できませんでした');
    expect(page.querySelector('.post-count')).toBeNull();
    show.click();
    postsRequest().flush([]);
    fixture.detectChanges();
    expect(page.querySelector('.post-list [role="alert"]')).toBeNull();
    expect(page.querySelector('.post-list .post-thread[role="status"]')?.textContent).toContain(
      '表示できる投稿がありません',
    );
  });

  it('来店日付を選んで表示すると来店日付で検索し、検索した来店日の人数を表示する', async () => {
    const stores = [
      { id: 'store-a', name: '店舗A' },
      { id: 'store-b', name: '店舗B' },
    ];
    const { fixture, router, http, page, button } = await openBbsDetail(stores);
    const radio = await TestbedHarnessEnvironment.loader(fixture).getHarness(
      MatRadioGroupHarness.with({ selector: '.post-date-type' }),
    );
    const label = () => page.querySelector('.post-date mat-label')?.textContent;
    const show = page.querySelector<HTMLButtonElement>('.post-filter button[mat-flat-button]')!;
    expect(await radio.getCheckedValue()).toBe('POSTED');
    expect(label()).toBe('投稿日付');
    show.click();
    const posted = postsRequest();
    expect(posted.request.params.get('dateType')).toBe('POSTED');
    posted.flush([]);

    await radio.checkRadioButton({ label: '来店日付' });
    expect(label()).toBe('来店日付');
    http.expectNone(req => req.url.endsWith('/posts'));
    button.click();
    http.expectOne('/batch-api/analyze-bbs').flush(null);
    visitorsRequest().flush(null);
    const reloaded = postsRequest();
    expect(reloaded.request.params.get('dateType')).toBe('POSTED');
    reloaded.flush([]);
    http.expectOne(happingBarsUrl).flush(stores);

    show.click();
    const visited = postsRequest();
    expect(visited.request.params.get('dateType')).toBe('VISITED');
    const date = visited.request.params.get('date')!;
    const counts = { femaleCount: 0, unknownGenderCount: 0 };
    visited.flush([
      {
        id: 'post-a',
        internalNo: '1',
        authorName: '常連',
        title: '予定',
        content: '本文',
        visits: [
          { visitDate: '2099-01-01', maleCount: 5, ...counts },
          { visitDate: date, maleCount: 2, ...counts },
        ],
      },
    ]);
    fixture.detectChanges();
    expect(page.querySelector<HTMLInputElement>('.visit-date input')!.value).toBe(
      page.querySelector<HTMLInputElement>('.post-date input')!.value,
    );
    expect(page.querySelector('app-visit-counts output')?.textContent).toBe('2');

    await router.navigateByUrl('/stores/store-b/bbs-analysis');
    fixture.detectChanges();
    http.expectOne(happingBarsUrl).flush(stores);
    fixture.detectChanges();
    expect(loadDetailData('store-b').get('dateType')).toBe('POSTED');
    fixture.detectChanges();
    expect(label()).toBe('投稿日付');
  });

  it.each([
    ['5:00より前は前日', '2026-12-17T04:59:59+09:00', '2026-12-16'],
    ['5:00以降は当日', '2026-12-17T05:00:00+09:00', '2026-12-17'],
  ])('投稿日付の初期表示を%sにする', async (_, now, expected) => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse(now));
    try {
      const { page, initialSearch } = await openBbsDetail([{ id: 'store-a', name: '店舗A' }]);
      expect(initialSearch.get('date')).toBe(expected);
      const input = page.querySelector<HTMLInputElement>('.post-date input')!;
      expect(input.value).toBe(new Date(`${expected}T00:00:00`).toLocaleDateString('ja-JP'));
    } finally {
      clock.mockRestore();
    }
  });

  it('取得年月日を選んで手動実行でき、投稿の検索日には影響せず、店舗を変えると初期値に戻る', async () => {
    const stores = [
      { id: 'store-a', name: '店舗A' },
      { id: 'store-b', name: '店舗B' },
    ];
    const { fixture, router, http, page, button, initialSearch } = await openBbsDetail(stores);
    const initialDate = initialSearch.get('date')!;
    const value = (selector: string) => page.querySelector<HTMLInputElement>(`${selector} input`)!.value;
    const initialValue = value('.post-date');
    expect(value('.analysis-date')).toBe(initialValue);
    const toggle = await TestbedHarnessEnvironment.loader(fixture).getHarness(
      MatDatepickerToggleHarness.with({ ancestor: '.analysis-date' }),
    );
    await toggle.openCalendar();
    const day = initialDate.endsWith('-01') ? 2 : 1;
    await (await toggle.getCalendar()).selectCell({ text: `${day}日` });
    await expect.poll(() => toggle.isCalendarOpen()).toBe(false);
    expect(value('.post-date')).toBe(initialValue);

    button.click();
    const run = http.expectOne('/batch-api/analyze-bbs');
    expect(run.request.body.targetDate).toBe(`${initialDate.slice(0, 8)}0${day}`);
    run.flush(null);
    visitorsRequest().flush(null);
    const posts = postsRequest();
    expect(posts.request.params.get('date')).toBe(initialDate);
    posts.flush([]);
    http.expectOne(happingBarsUrl).flush(stores);

    await router.navigateByUrl('/stores/store-b/bbs-analysis');
    fixture.detectChanges();
    http.expectOne(happingBarsUrl).flush(stores);
    fixture.detectChanges();
    loadDetailData('store-b');
    fixture.detectChanges();
    expect(value('.analysis-date')).toBe(initialValue);
  });

  it('保存済みの投稿がある店舗では投稿Noまでの解析を初期値とし、選んだ範囲を再実行後も保ち、店舗を変えると初期値に戻す', async () => {
    const stores = [
      { id: 'store-a', name: '店舗A', hasBbsPosts: true },
      { id: 'store-b', name: '店舗B', hasBbsPosts: true },
    ];
    const { fixture, router, http, page, button, initialSearch } = await openBbsDetail(stores);
    const radio = await rangeRadio(fixture);
    const dateInput = () => page.querySelector<HTMLInputElement>('.analysis-date input');
    expect(await radio.getCheckedValue()).toBe('POST_NO');
    expect(dateInput()).toBeNull();

    button.click();
    fixture.detectChanges();
    const radioInputs = Array.from(page.querySelectorAll<HTMLInputElement>('.analysis-range input'));
    expect(radioInputs.map(input => input.disabled)).toEqual([true, true]);
    const run = http.expectOne('/batch-api/analyze-bbs');
    expect(run.request.body).toEqual({ storeId: 'store-a', skipRecentSuccess: true, untilSavedPost: true });
    run.flush(null);
    visitorsRequest().flush(null);
    postsRequest().flush([]);
    http.expectOne(happingBarsUrl).flush(stores);
    fixture.detectChanges();
    expect(radioInputs.map(input => input.disabled)).toEqual([false, false]);
    expect(await radio.getCheckedValue()).toBe('POST_NO');

    await radio.checkRadioButton({ label: '取得年月日で解析' });
    expect(dateInput()?.disabled).toBe(false);
    await expect.poll(() => document.querySelector(bbsProgressDialog)).toBeNull();
    button.click();
    const dateRun = http.expectOne('/batch-api/analyze-bbs');
    expect(dateRun.request.body).toEqual({
      storeId: 'store-a',
      skipRecentSuccess: true,
      targetDate: initialSearch.get('date'),
    });
    dateRun.flush(null);
    visitorsRequest().flush(null);
    postsRequest().flush([]);
    http.expectOne(happingBarsUrl).flush(stores);
    fixture.detectChanges();
    expect(await radio.getCheckedValue()).toBe('DATE');

    await router.navigateByUrl('/stores/store-b/bbs-analysis');
    fixture.detectChanges();
    http.expectOne(happingBarsUrl).flush(stores);
    fixture.detectChanges();
    loadDetailData('store-b');
    fixture.detectChanges();
    expect(await (await rangeRadio(fixture)).getCheckedValue()).toBe('POST_NO');
    expect(dateInput()).toBeNull();
  });

  it('保存済みの投稿がない店舗では投稿Noまでの解析を選択できず、解析で投稿が保存されると初期値になる', async () => {
    const { fixture, http, page, button, initialSearch } = await openBbsDetail([
      { id: 'store-a', name: '店舗A', hasBbsPosts: false },
    ]);
    const radio = await postNoRadio(fixture);
    expect(await radio.isDisabled()).toBe(true);
    expect(page.querySelectorAll('.analysis-range input:disabled')).toHaveLength(1);
    const unavailable = page.querySelector('.range-note')!;
    expect(unavailable.textContent).toBe('保存済みの投稿がないため選べません');
    expect(page.querySelector('.analysis-range input:disabled')?.getAttribute('aria-describedby')).toBe(unavailable.id);

    button.click();
    const run = http.expectOne('/batch-api/analyze-bbs');
    expect(run.request.body.targetDate).toBe(initialSearch.get('date'));
    run.flush({ html: '' });
    visitorsRequest().flush(null);
    postsRequest().flush([]);
    http.expectOne(happingBarsUrl).flush([{ id: 'store-a', name: '店舗A', hasBbsPosts: true }]);
    fixture.detectChanges();
    expect(await radio.isDisabled()).toBe(false);
    expect(await radio.isChecked()).toBe(true);
    expect(page.querySelector('.range-note')).toBeNull();
  });

  it('投稿内容リストのカレンダーで投稿日を変更できる', async () => {
    const stores = [
      { id: 'store-a', name: '店舗A' },
      { id: 'store-b', name: '店舗B' },
    ];
    const { fixture, router, http, page, button } = await openBbsDetail(stores);
    const input = () => page.querySelector<HTMLInputElement>('.post-date input')!;
    const japanDate = new Date(Date.now() - 5 * 60 * 60 * 1000).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' });
    const [year, month, date] = japanDate.split('/').map(Number);
    const today = new Date(year, month - 1, date);
    expect(input().value).toBe(today.toLocaleDateString('ja-JP'));
    const toggle = await TestbedHarnessEnvironment.loader(fixture).getHarness(
      MatDatepickerToggleHarness.with({ ancestor: '.post-date' }),
    );
    await toggle.openCalendar();
    const calendar = await toggle.getCalendar();
    const day = today.getDate() === 1 ? 2 : 1;
    await calendar.selectCell({ text: `${day}日` });
    today.setDate(day);
    expect(input().value).toBe(today.toLocaleDateString('ja-JP'));
    await expect.poll(() => toggle.isCalendarOpen()).toBe(false);
    const show = page.querySelector<HTMLButtonElement>('.post-filter mat-form-field + button')!;
    expect(show.textContent?.trim()).toBe('表示');
    expect(page.querySelector('.post-list p')?.textContent?.trim()).toBe('表示できる投稿がありません。');
    show.click();
    fixture.detectChanges();
    const selectedDate = today.toLocaleDateString('ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit' });
    const request = postsRequest();
    expect(request.request.params.get('date')).toBe(selectedDate.replaceAll('/', '-'));
    request.flush([]);
    fixture.detectChanges();
    expect(page.querySelector('.post-list p')?.textContent).toContain(selectedDate);

    button.click();
    http.expectOne('/batch-api/analyze-bbs').flush(null);
    visitorsRequest().flush(null);
    const reloaded = postsRequest();
    expect(reloaded.request.params.get('date')).toBe(request.request.params.get('date'));
    reloaded.flush([]);
    http.expectOne(happingBarsUrl).flush(stores);
    fixture.detectChanges();
    expect(page.querySelector('.post-list p')?.textContent).toContain(selectedDate);

    await router.navigateByUrl('/stores/store-b/bbs-analysis');
    fixture.detectChanges();
    http.expectOne(happingBarsUrl).flush(stores);
    fixture.detectChanges();
    loadDetailData('store-b');
    fixture.detectChanges();
    expect(input().value).toBe(japanDate);
    expect(page.querySelector('.post-list p')?.textContent?.trim()).toBe('表示できる投稿がありません。');
  });

  it.each([
    ['SUCCESS', '成功', '2026-12-01T00:00:00Z', '26/12/01 09:00:00'],
    ['ERROR', '失敗', '2026-12-02T00:00:00Z', '26/12/02 09:00:00'],
    ['PENDING', '未実行', null, '-'],
    [undefined, '未実行', undefined, '-'],
  ])(
    'shows the tooltip and execution time for BBS analysis status %s',
    async (bbsAnalyticsStatus, label, bbsAnalyticsLastExecutedAt, timestamp) => {
      const fixture = TestBed.createComponent(AdminAppComponent);
      fixture.detectChanges();
      const page: HTMLElement = fixture.nativeElement;

      await TestBed.inject(Router).navigateByUrl('/stores/store-a/bbs-analysis');
      fixture.detectChanges();
      TestBed.inject(HttpTestingController)
        .expectOne('/api/admin/happing-bars')
        .flush([{ id: 'store-a', name: '店舗A', bbsAnalyticsStatus, bbsAnalyticsLastExecutedAt }]);
      fixture.detectChanges();
      loadDetailData('store-a');

      const status = page.querySelector('.store-summary .analysis-status');
      expect(status?.textContent).toContain('直近のBBS解析');
      const executionTime = status?.querySelector('.analysis-timestamp');
      expect(executionTime?.textContent?.trim()).toBe(timestamp);
      const manualRunButton = status?.querySelector<HTMLButtonElement>('.analysis-actions .manual-run-button');
      expect(manualRunButton?.textContent?.trim()).toBe('BBS解析手動実行');
      expect(manualRunButton?.disabled).toBe(false);
      await expectEmptyHtml(page);
      expect(page.querySelector('app-bbs-html-viewer')).toBeNull();
      expect(status?.firstElementChild?.textContent?.trim()).toBe(label);
      expect(status?.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(label);
      const tooltip = await TestbedHarnessEnvironment.loader(fixture).getHarness(
        MatTooltipHarness.with({ selector: '.analysis-status-icon' }),
      );
      await tooltip.show();
      expect(await tooltip.getTooltipText()).toBe(label);
    },
  );

  const previousBbsExecution = {
    bbsAnalyticsStatus: 'SUCCESS' as const,
    bbsAnalyticsLastExecutedAt: '2026-12-01T00:00:00Z',
    timestamp: '26/12/01 09:00:00',
  };

  async function openBbsDetail(
    stores: readonly Pick<
      HappingBar,
      'id' | 'name' | 'bbsAnalyticsStatus' | 'bbsAnalyticsLastExecutedAt' | 'hasBbsPosts'
    >[],
  ) {
    const fixture = TestBed.createComponent(AdminAppComponent);
    const router = TestBed.inject(Router);
    const http = TestBed.inject(HttpTestingController);
    const page: HTMLElement = fixture.nativeElement;

    fixture.detectChanges();
    await router.navigateByUrl('/stores/store-a/bbs-analysis');
    fixture.detectChanges();
    http.expectOne(happingBarsUrl).flush(stores);
    fixture.detectChanges();
    const initialSearch = loadDetailData('store-a');

    const button = page.querySelector<HTMLButtonElement>('.manual-run-button')!;
    return { fixture, router, http, page, button, initialSearch };
  }

  it('スキップ時はトーストだけで知らせ、同じ店舗で取得済みのJSONを維持する', async () => {
    const stores = [{ id: 'store-a', name: '店舗A' }];
    const { fixture, http, page, button, router } = await openBbsDetail(stores);
    const toasts = spyOnToasts();
    const html = '{"posts":[{"message":"取得済み"}]}';
    for (const skipped of [true, false, true]) {
      button.click();
      fixture.detectChanges();
      const run = http.expectOne('/batch-api/analyze-bbs');
      if (skipped) run.flush(null, { status: 204, statusText: 'No Content' });
      else run.flush({ html });
      visitorsRequest().flush(null);
      postsRequest().flush([]);
      http.expectOne(happingBarsUrl).flush(stores);
      fixture.detectChanges();
      await expect.poll(() => document.querySelector(bbsProgressDialog)).toBeNull();
      expect(toasts().at(-1)).toEqual(
        skipped ? ['BBS解析をスキップしました', 'success-toast'] : ['BBS解析に成功しました', 'success-toast'],
      );
      expect(page.textContent).not.toContain('スキップしました');
    }
    await expect.poll(() => page.querySelector('.cm-content')?.textContent).toContain('取得済み');
    expect(toasts()).toHaveLength(3);

    await router.navigateByUrl('/stores/store-b/bbs-analysis');
    fixture.detectChanges();
    http.expectOne(happingBarsUrl).flush([{ id: 'store-b', name: '店舗B' }]);
    fixture.detectChanges();
    loadDetailData('store-b');
    await expectEmptyHtml(page);
  });

  it.each([
    [200, '人数解析に失敗しました'],
    [204, '人数解析に失敗しました'],
    [422, 'BBS解析と人数解析に失敗しました'],
  ])('人数解析の失敗をトーストで知らせ、一覧は再取得する（BBS解析の応答: %i）', async (status, message) => {
    const stores = [{ id: 'store-a', name: '店舗A' }];
    const { fixture, http, button } = await openBbsDetail(stores);
    const toasts = spyOnToasts();
    button.click();
    const body = status === 200 ? { html: '' } : null;
    http.expectOne('/batch-api/analyze-bbs').flush(body, { status, statusText: 'Status' });
    visitorsRequest().flush(null, { status: 422, statusText: 'Unprocessable Content' });
    fixture.detectChanges();
    const step = document.querySelector(`${bbsProgressDialog} app-analysis-step:last-child`);
    expect(step?.textContent?.trim()).toBe('人数解析失敗');
    postsRequest().flush([]);
    http.expectOne(happingBarsUrl).flush(stores);
    expect(toasts()).toEqual([[message, 'error-toast']]);
  });

  async function saveAuthor() {
    const detail = await openBbsDetail([{ id: 'store-a', name: '店舗A' }]);
    const { page, http, fixture } = detail;
    fixture.detectChanges();
    const field = page.querySelector<HTMLInputElement>('app-excluded-authors input')!;
    field.value = '店長';
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    page.querySelector<HTMLButtonElement>('.save-authors')!.click();
    const url = `${happingBarsUrl}/store-a/excluded-authors`;
    http.expectNone(happingBarsUrl);
    http.expectOne({ method: 'PATCH', url }).flush(null);
    return { ...detail, url };
  }

  it('starts manual analysis even while the store is refreshing after a save', async () => {
    const { button, http, fixture, url } = await saveAuthor();
    const refresh = http.expectOne(happingBarsUrl);
    http.expectOne(url).flush({ selected: ['店長'], candidates: [] });
    button.click();
    fixture.detectChanges();
    expect(refresh.cancelled).toBe(true);
    http.expectOne('/batch-api/analyze-bbs').flush({ html: '<p>更新</p>' });
    visitorsRequest().flush(null);
    postsRequest().flush([]);
    http.expectOne(happingBarsUrl).flush([{ id: 'store-a', name: '店舗A' }]);
    fixture.detectChanges();
    expect(button.disabled).toBe(false);
  });

  it('refreshes the store and selected authors after saving exclusions', async () => {
    const { page, http, fixture, url } = await saveAuthor();
    http.expectOne(happingBarsUrl).flush([{ id: 'store-a', name: '更新後の店舗A' }]);
    http.expectOne({ method: 'GET', url }).flush({ selected: ['店長', '公式'], candidates: [] });
    fixture.detectChanges();
    expect(page.querySelector('.store-name')?.textContent).toBe('更新後の店舗A');
    expect(page.querySelectorAll('mat-chip-row')).toHaveLength(2);
  });

  it.each([
    {
      scenario: 'success with skipping disabled',
      responseStatus: 200,
      refreshStatus: 200,
      skipRecentSuccess: false,
      html: '<script>alert("BBS")</script><p>掲示板</p>',
      bbsAnalyticsStatus: 'SUCCESS',
      bbsAnalyticsLastExecutedAt: '2026-12-02T00:00:00Z',
      label: '成功',
      timestamp: '26/12/02 09:00:00',
      alert: null,
    },
    {
      scenario: 'skip',
      responseStatus: 204,
      refreshStatus: 200,
      html: '',
      ...previousBbsExecution,
      label: '成功',
      alert: null,
    },
    {
      scenario: 'analysis failure',
      responseStatus: 422,
      refreshStatus: 200,
      html: '<h1>Not Found</h1>',
      bbsAnalyticsStatus: 'ERROR',
      bbsAnalyticsLastExecutedAt: '2026-12-02T00:00:00Z',
      label: '失敗',
      timestamp: '26/12/02 09:00:00',
      alert: 'BBS解析を完了できませんでした。',
    },
    {
      scenario: 'refresh failure',
      responseStatus: 200,
      refreshStatus: 500,
      html: '<p>掲示板</p>',
      ...previousBbsExecution,
      label: '成功',
      alert: '最新のBBS解析結果を取得できませんでした。',
    },
  ])(
    'handles manual BBS execution with $scenario',
    async ({
      responseStatus,
      refreshStatus,
      html,
      bbsAnalyticsStatus,
      bbsAnalyticsLastExecutedAt,
      label,
      timestamp,
      alert,
      skipRecentSuccess = true,
    }) => {
      const store = {
        id: 'store-a',
        name: '店舗A',
        bbsAnalyticsStatus: previousBbsExecution.bbsAnalyticsStatus,
        bbsAnalyticsLastExecutedAt: previousBbsExecution.bbsAnalyticsLastExecutedAt,
      };
      const { fixture, router, http, page, button, initialSearch } = await openBbsDetail([store]);
      const toasts = spyOnToasts();
      const skipToggle = page.querySelector<HTMLButtonElement>('[role="switch"]')!;
      expect(skipToggle.getAttribute('aria-checked')).toBe('true');
      if (!skipRecentSuccess) {
        skipToggle.click();
        fixture.detectChanges();
        expect(skipToggle.getAttribute('aria-checked')).toBe('false');
      }
      expect(button.querySelector('svg')).not.toBeNull();
      expect(document.querySelector(bbsProgressDialog)).toBeNull();

      button.click();
      fixture.detectChanges();
      const dialog = document.querySelector(bbsProgressDialog);
      const steps = () =>
        Array.from(dialog!.querySelectorAll('app-analysis-step'), step => [
          step.getAttribute('data-state'),
          step.textContent?.trim(),
          step.querySelector('[role="progressbar"]')?.getAttribute('aria-label') ?? null,
          !!step.querySelector('path'),
        ]);
      expect(dialog?.querySelector('#bbs-analysis-progress-label')?.textContent).toBe(store.name);
      expect(steps()).toEqual([
        ['running', 'BBS解析中', 'BBS解析の進行状況', false],
        ['pending', '人数解析', null, false],
      ]);
      const backdrop = document.querySelector<HTMLElement>('.cdk-overlay-dark-backdrop');
      expect(backdrop).not.toBeNull();
      backdrop?.click();
      expect(document.querySelector(bbsProgressDialog)).toBe(dialog);
      expect(button.disabled).toBe(true);
      expect(skipToggle.disabled).toBe(true);
      expect(page.querySelector('.analysis-timestamp')?.textContent?.trim()).toBe(previousBbsExecution.timestamp);
      const run = http.expectOne({ method: 'POST', url: '/batch-api/analyze-bbs' });
      const targetDate = initialSearch.get('date');
      expect(run.request.body).toEqual({ storeId: 'store-a', skipRecentSuccess, targetDate });
      const dateInput = page.querySelector<HTMLInputElement>('.analysis-date input')!;
      expect(dateInput.disabled).toBe(true);
      button.click();
      http.expectNone('/batch-api/analyze-bbs');
      http.expectNone(happingBarsUrl);
      if (responseStatus === 200) {
        run.flush({ html });
      } else {
        run.flush(html ? { html } : null, {
          status: responseStatus,
          statusText: responseStatus === 204 ? 'No Content' : 'Unprocessable Content',
        });
      }
      http.expectNone(req => req.url.endsWith('/posts'));
      fixture.detectChanges();
      const bbsStep = {
        200: ['done', 'BBS解析完了', null, true],
        204: ['skipped', 'BBS解析スキップ', null, true],
        422: ['failed', 'BBS解析失敗', null, true],
      }[responseStatus];
      expect(steps()).toEqual([bbsStep, ['running', '人数解析中', '人数解析の進行状況', false]]);
      visitorsRequest().flush(null, { status: 204, statusText: 'No Content' });
      fixture.detectChanges();
      expect(steps()).toEqual([bbsStep, ['done', '人数解析完了', null, true]]);
      postsRequest().flush([]);
      const refresh = http.expectOne({ method: 'GET', url: happingBarsUrl });
      expect(document.querySelector(bbsProgressDialog)).toBe(dialog);
      expect(button.disabled).toBe(true);
      if (refreshStatus === 200) {
        refresh.flush([{ ...store, bbsAnalyticsStatus, bbsAnalyticsLastExecutedAt }]);
      } else {
        refresh.flush(null, { status: refreshStatus, statusText: 'Internal Server Error' });
      }
      const toast = {
        200: ['BBS解析に成功しました', 'success-toast'],
        204: ['BBS解析をスキップしました', 'success-toast'],
        422: ['BBS解析に失敗しました', 'error-toast'],
      }[responseStatus];
      expect(toasts()).toEqual([toast]);
      fixture.detectChanges();
      await expect.poll(() => document.querySelector(bbsProgressDialog)).toBeNull();
      expect(button.disabled).toBe(false);
      expect(skipToggle.disabled).toBe(false);
      expect(dateInput.disabled).toBe(false);
      expect(page.querySelector('.analysis-status-icon')?.textContent?.trim()).toBe(label);
      expect(page.querySelector('.analysis-timestamp')?.textContent?.trim()).toBe(timestamp);
      if (html) {
        await expect.poll(() => page.querySelector('app-bbs-html-viewer .cm-content')?.textContent).toContain('<');
      } else {
        await expectEmptyHtml(page);
      }
      expect(page.querySelector('script')).toBeNull();
      expect(page.querySelector('[role="alert"]')?.textContent?.trim() ?? null).toBe(alert);

      await router.navigateByUrl('/stores/store-b/bbs-analysis');
      fixture.detectChanges();
      http.expectOne(happingBarsUrl).flush([
        {
          id: 'store-b',
          name: '店舗B',
          bbsAnalyticsStatus: 'ERROR',
          bbsAnalyticsLastExecutedAt: '2026-12-01T00:00:00Z',
        },
      ]);
      fixture.detectChanges();
      loadDetailData('store-b');
      fixture.detectChanges();

      expect(page.querySelector('.store-name')?.textContent).toBe('店舗B');
      await expectEmptyHtml(page);
      expect(page.querySelector('.analysis-status-icon')?.textContent?.trim()).toBe('失敗');
      expect(page.querySelector('.analysis-timestamp')?.textContent?.trim()).toBe(previousBbsExecution.timestamp);
    },
  );

  it('店舗情報の応答を待たずに投稿と集計を取得し、先に届いた投稿も店舗情報と一緒に表示する', async () => {
    const fixture = TestBed.createComponent(AdminAppComponent);
    const page: HTMLElement = fixture.nativeElement;
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl('/stores/store-a/bbs-analysis');
    fixture.detectChanges();

    const store = http.expectOne(happingBarsUrl);
    postsRequest().flush([]);
    fixture.detectChanges();
    expect(page.querySelector('.post-list')).toBeNull();

    store.flush([{ id: 'store-a', name: '店舗A' }]);
    fixture.detectChanges();
    http.expectOne(`${happingBarsUrl}/store-a/excluded-authors`).flush({ selected: [], candidates: [] });
    expect(page.querySelector('.post-count')?.textContent).toBe('0件');
    expect(page.querySelector('app-visit-summary dd')?.textContent).toBe('0人');
  });

  it.each(['BBS解析', '人数解析'])('closes the BBS progress dialog when switching stores during %s', async step => {
    const stores = [
      { id: 'store-a', name: '店舗A' },
      { id: 'store-b', name: '店舗B' },
    ];

    const { fixture, router, http, page, button } = await openBbsDetail(stores);
    button.click();
    fixture.detectChanges();
    const bbsRun = http.expectOne('/batch-api/analyze-bbs');
    if (step === '人数解析') bbsRun.flush(null);
    const run = step === '人数解析' ? visitorsRequest() : bbsRun;
    expect(document.querySelector(bbsProgressDialog)).not.toBeNull();

    await router.navigateByUrl('/stores/store-b/bbs-analysis');
    fixture.detectChanges();
    expect(run.cancelled).toBe(true);
    http.expectOne(happingBarsUrl).flush(stores);
    fixture.detectChanges();
    loadDetailData('store-b');
    fixture.detectChanges();

    await expect.poll(() => document.querySelector(bbsProgressDialog)).toBeNull();
    expect(page.querySelector('.store-name')?.textContent).toBe('店舗B');
    expect(page.querySelector<HTMLButtonElement>('.manual-run-button')?.disabled).toBe(false);
  });

  it.each([
    ['missing store', '店舗が見つかりません。'],
    ['request failure', '店舗情報を取得できませんでした。'],
  ])('handles a %s when opening a detail URL directly', async (scenario, message) => {
    const fixture = TestBed.createComponent(AdminAppComponent);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    const http = TestBed.inject(HttpTestingController);

    await TestBed.inject(Router).navigateByUrl('/stores/store-a/bbs-analysis');
    fixture.detectChanges();
    expect(page.querySelector('[role="status"]')?.textContent).toBe('店舗情報を読み込んでいます。');

    postsRequest().flush(null, { status: 404, statusText: 'Not Found' });
    const request = http.expectOne('/api/admin/happing-bars');
    if (scenario === 'request failure') {
      request.flush(null, { status: 500, statusText: 'Internal Server Error' });
    } else {
      request.flush([{ id: 'store-b', name: '店舗B' }]);
    }
    fixture.detectChanges();

    expect(page.querySelector('[role="status"]')?.textContent).toBe(message);
    expect(page.querySelector('main h2')).toBeNull();
  });
});
