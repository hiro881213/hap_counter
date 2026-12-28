import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatButtonToggleGroupHarness } from '@angular/material/button-toggle/testing';
import { MatDatepickerInputHarness } from '@angular/material/datepicker/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeleteConfirmationDialogComponent } from '../../shared/dialogs/delete-confirmation-dialog';
import { locationsUrl } from '../../shared/location-catalog';
import { district, prefecture, region } from '../../testing/location-fixtures';
import { spyOnToasts } from '../../testing/toast';
import { storeRegionStorageKey } from '../store-list/store-region';
import { happingBarsUrl } from '../store-list/store-record';
import { type AnalysisErrorPost, analysisErrorPostsUrl } from './analysis-error-post';
import { AnalysisErrorPostsComponent } from './analysis-error-posts';

const kantoPost: AnalysisErrorPost = {
  id: 'post-kanto',
  storeId: 'store-kanto',
  storeName: '新宿の店舗',
  storeLocationId: district.identifierId,
  internalNo: '12',
  authorName: 'たろう',
  authorType: 'CAPPLE',
  title: '今夜行きます',
  content: '22時ごろ\n2人で',
  createdAt: '2026-12-21T13:00:00Z',
  postedAt: '2026-12-21T12:34:56Z',
};
// 地区が未設定の店舗の投稿は、どちらの地方でも表示する。
const unknownRegionPost: AnalysisErrorPost = {
  id: 'post-unknown',
  storeId: 'store-unknown',
  storeName: '地区未設定の店舗',
  storeLocationId: null,
  internalNo: '3',
  authorName: 'はなこ',
  authorType: 'WOMAN',
  title: '日時不明',
  content: '本文',
  createdAt: '2026-12-21T01:02:03Z',
  postedAt: null,
};

describe('AnalysisErrorPostsComponent', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-22T04:59:59+09:00'));
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    localStorage.removeItem(storeRegionStorageKey);
    vi.useRealTimers();
  });

  function mount() {
    const fixture = TestBed.createComponent(AnalysisErrorPostsComponent);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const page = fixture.nativeElement as HTMLElement;
    const respond = (date: string, posts: readonly AnalysisErrorPost[]) => {
      http.expectOne(`${analysisErrorPostsUrl}?date=${date}`).flush(posts);
      http.expectOne(locationsUrl).flush([region, prefecture, district]);
      fixture.detectChanges();
    };
    const text = (element: Element | null) => element?.textContent?.replace(/\s+/g, ' ').trim();
    // 投稿ごとのカードを、店舗名・投稿者名と投稿時間・タイトル・本文・来店情報に分けて読む。
    const cards = () =>
      Array.from(page.querySelectorAll('.post-card'), card =>
        ['.store-link', '.post-byline', '.post-title', '.post-content', '.visit-controls'].map(selector =>
          text(card.querySelector(selector)),
        ),
      );
    return { fixture, page, http, loader, respond, cards };
  }

  async function checkedRegion(loader: ReturnType<typeof mount>['loader']) {
    const [checked] = await (await loader.getHarness(MatButtonToggleGroupHarness)).getToggles({ checked: true });
    return checked.getText();
  }

  it('shows the title, region toggle, post date, show and bulk save buttons in the header', async () => {
    const { page, loader, respond } = mount();
    respond('2026-12-21', []);

    expect(page.querySelector('.list-heading > h1')?.textContent).toBe('解析エラー投稿一覧');
    expect(page.querySelector('.list-heading > .region-toggle')).not.toBeNull();
    const toggles = await (await loader.getHarness(MatButtonToggleGroupHarness)).getToggles();
    expect(await Promise.all(toggles.map(toggle => toggle.getText()))).toEqual(['関西', '関東']);
    expect(await checkedRegion(loader)).toBe('関西');

    // 投稿日付は日本時間の5:00に切り替わるため、4:59:59は前日になる。
    const input = await loader.getHarness(MatDatepickerInputHarness);
    expect(await input.getValue()).toBe('2026/12/21');
    expect(await input.hasCalendar()).toBe(true);
    expect(Array.from(page.querySelector('.list-actions')!.children, child => child.textContent?.trim())).toEqual([
      expect.stringContaining('投稿日付'),
      '表示',
      '一括保存',
    ]);
    const buttons = await loader.getAllHarnesses(MatButtonHarness.with({ selector: '.list-action-button' }));
    expect(await Promise.all(buttons.map(button => button.isDisabled()))).toEqual([false, true]);
    // 追加・更新のボタンは置かない。
    expect(page.querySelectorAll('.icon-button')).toHaveLength(0);
    expect(page.textContent).toContain('2026/12/21の関西の解析エラー投稿はありません。');
  });

  it('lists the posts with store name, posting time and author, and title above the content for the selected region', async () => {
    localStorage.setItem(storeRegionStorageKey, '関東');
    const { page, loader, respond, cards } = mount();
    respond('2026-12-21', [kantoPost, unknownRegionPost]);

    // 表ではなく、投稿を1件ずつのカードにして並べる。
    expect(page.querySelector('table')).toBeNull();
    // カードを並べるため、一覧の枠と背景は消してカードを画面の背景に直接置く。
    expect(page.querySelector('app-admin-list')?.classList.contains('cards')).toBe(true);
    expect(page.querySelector('ol.post-cards')?.getAttribute('aria-label')).toBe('解析エラー投稿一覧');
    expect(cards()).toEqual([
      ['新宿の店舗', 'たろう26/12/21 21:34:56', '今夜行きます', '22時ごろ 2人で', '来店年月日 − 0 + − 0 + − 0 +'],
      [
        '地区未設定の店舗',
        'はなこ26/12/21 10:02:03投稿日時不明のため取得日時',
        '日時不明',
        '本文',
        '来店年月日 − 0 + − 0 + − 0 +',
      ],
    ]);
    // カードの上段に、操作のアイコン・店舗名・投稿番号・削除アイコンを並べる。
    const headers = Array.from(page.querySelectorAll('.post-card > .post-card-header'));
    const parts = ['post-action-status', 'store-link', 'post-no', 'post-row-action'];
    const headerParts = (header: Element) =>
      Array.from(header.children, child => parts.find(name => child.classList.contains(name)));
    expect(headers.map(headerParts)).toEqual([parts, parts]);
    expect(headers.map(header => header.querySelector('.post-no')?.textContent)).toEqual(['No.12', 'No.3']);
    // 投稿者タイプのアイコンを吹き出しの左に置き、吹き出しには投稿者名と投稿時間、タイトル、本文の順に表示する。
    const messages = Array.from(page.querySelectorAll('.post-card-body > .post-message'));
    expect(messages.map(message => message.firstElementChild?.getAttribute('aria-label'))).toEqual([
      'カップル',
      '女性',
    ]);
    expect(messages.map(message => message.querySelector('svg')?.getAttribute('data-type'))).toEqual([
      'CAPPLE',
      'WOMAN',
    ]);
    expect(Array.from(messages[0].querySelectorAll('.post-bubble > div'), div => div.className)).toEqual([
      'post-byline',
      'post-title',
      'post-content',
    ]);
    // 削除アイコンはカードの上段の右端に置く。
    expect(headers.map(header => header.lastElementChild?.getAttribute('aria-label'))).toEqual([
      '新宿の店舗の投稿No.12を削除',
      '地区未設定の店舗の投稿No.3を削除',
    ]);
    expect(headers.every(header => header.lastElementChild?.matches('button[appListDelete].list-row-action'))).toBe(
      true,
    );
    // 投稿者名は太字で目立たせる。
    const styles = (selector: string) => Array.from(page.querySelectorAll(selector), cell => getComputedStyle(cell));
    expect(styles('.post-card .post-author').map(style => style.fontWeight)).toEqual(['600', '600']);
    expect(page.querySelector('.post-card a')?.getAttribute('href')).toBe('/stores/store-kanto/bbs-analysis');
    expect(page.querySelector('.list-count')?.textContent).toBe('2件');

    const [kansai] = await (await loader.getHarness(MatButtonToggleGroupHarness)).getToggles({ text: '関西' });
    await kansai.check();
    expect(cards().map(card => card[0])).toEqual(['地区未設定の店舗']);
    expect(page.querySelector('.list-count')?.textContent).toBe('1件');
  });

  it('places the visit date and male, female and unknown counts with plus and minus buttons on each card', async () => {
    localStorage.setItem(storeRegionStorageKey, '関東');
    const { page, fixture, loader, respond } = mount();
    respond('2026-12-21', [kantoPost, unknownRegionPost]);
    const firstCard = page.querySelector<HTMLElement>('.post-card')!;
    // 投稿内容の右に、来店年月日と人数をまとめた入力を置く。
    const body = firstCard.querySelector('.post-card-body')!;
    expect(Array.from(body.children, child => child.className)).toEqual(['post-message', 'visit-controls']);
    expect(body.querySelector('.visit-controls')?.getAttribute('aria-label')).toBe('新宿の店舗の投稿No.12の来店情報');
    expect(Array.from(body.querySelector('.visit-controls')!.children, child => child.localName)).toEqual([
      'mat-form-field',
      'app-visit-counts',
    ]);
    const groups = Array.from(firstCard.querySelectorAll('app-visit-counts [role="group"]'));
    expect(groups.map(group => group.getAttribute('aria-label'))).toEqual(['男性', '女性', '不明']);
    const count = (label: string) =>
      firstCard.querySelector(`output[aria-label="${label}の人数"]`)?.textContent?.trim();
    const button = (label: string) => firstCard.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
    expect(button('男性を1人減らす').disabled).toBe(true);

    button('男性を1人増やす').click();
    button('男性を1人増やす').click();
    button('女性を1人増やす').click();
    button('不明を1人増やす').click();
    fixture.detectChanges();
    button('不明を1人減らす').click();
    fixture.detectChanges();
    expect([count('男性'), count('女性'), count('不明')]).toEqual(['2', '1', '0']);
    // 他のカードの人数は変わらない。
    const secondCard = page.querySelectorAll('.post-card')[1];
    expect(Array.from(secondCard.querySelectorAll('output'), output => output.textContent?.trim())).toEqual([
      '0',
      '0',
      '0',
    ]);

    const [visitDate] = await loader.getAllHarnesses(MatDatepickerInputHarness.with({ selector: '.visit-date input' }));
    expect(await visitDate.getValue()).toBe('2026/12/21');

    // 人数を入力した投稿は編集中になるため、取り消してから削除設定する。
    button('新宿の店舗の投稿No.12の編集を取り消す').click();
    fixture.detectChanges();
    // 削除設定した投稿は入力できない。
    firstCard.querySelector<HTMLButtonElement>('.post-row-action')!.click();
    fixture.detectChanges();
    expect(await visitDate.isDisabled()).toBe(true);
    expect(firstCard.querySelector('app-visit-counts')?.hasAttribute('inert')).toBe(true);
  });

  it.each([
    ['2026-12-22T04:59:59+09:00', '2026-12-21'],
    ['2026-12-22T05:00:00+09:00', '2026-12-22'],
  ])('defaults the visit date to the current date switching at 5:00 Japan time (%s)', async (now, today) => {
    vi.setSystemTime(new Date(now));
    localStorage.setItem(storeRegionStorageKey, '関東');
    const { page, fixture, http, loader, respond } = mount();
    respond(today, []);
    // 過去の投稿日付を表示しても、投稿日付ではなく当日を初期値にする。
    await (await loader.getHarness(MatDatepickerInputHarness)).setValue('2026/12/15');
    await (await loader.getHarness(MatButtonHarness.with({ text: '表示' }))).click();
    respond('2026-12-15', [kantoPost]);

    // 来店年月日を選ばなくても、人数を入力すれば初期値の日付で登録できる。
    page.querySelector<HTMLButtonElement>('button[aria-label="男性を1人増やす"]')!.click();
    fixture.detectChanges();
    await (await loader.getHarness(MatButtonHarness.with({ text: '一括保存' }))).click();
    const put = http.expectOne({ method: 'PUT', url: `${happingBarsUrl}/store-kanto/posts/post-kanto/visits` });
    expect(put.request.body).toEqual({ visitDate: today, maleCount: 1, femaleCount: 0, unknownGenderCount: 0 });
    put.flush(null);
    respond('2026-12-15', []);
  });

  it('uses the event date as the initial visit date of replies to an event', async () => {
    localStorage.setItem(storeRegionStorageKey, '関東');
    const { fixture, page, http, loader, respond } = mount();
    respond('2026-12-21', [
      { ...kantoPost, eventDate: '2026-12-24' },
      { ...unknownRegionPost, eventDate: null },
    ]);

    const dates = await loader.getAllHarnesses(MatDatepickerInputHarness.with({ ancestor: '.post-card' }));
    expect(await Promise.all(dates.map(date => date.getValue()))).toEqual(['2026/12/24', '2026/12/21']);

    page.querySelector<HTMLButtonElement>('.post-card app-visit-counts button:not(:disabled)')!.click();
    fixture.detectChanges();
    await (await loader.getHarness(MatButtonHarness.with({ text: '一括保存' }))).click();
    const request = http.expectOne(`${happingBarsUrl}/store-kanto/posts/post-kanto/visits`);
    expect(request.request.body.visitDate).toBe('2026-12-24');
    request.flush(null);
    respond('2026-12-21', []);
  });

  it('shows the editing icon and an undo button once any count is entered', async () => {
    localStorage.setItem(storeRegionStorageKey, '関東');
    const { page, fixture, loader, respond } = mount();
    respond('2026-12-21', [kantoPost, unknownRegionPost]);
    const [firstCard, secondCard] = Array.from(page.querySelectorAll<HTMLElement>('.post-card'));
    const statuses = () =>
      Array.from(page.querySelectorAll('.post-card .post-action-status'), icon => [
        icon.getAttribute('data-action'),
        icon.getAttribute('aria-label'),
      ]);
    const click = (card: HTMLElement, label: string) => {
      card.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click();
      fixture.detectChanges();
    };
    const [firstDate, secondDate] = await loader.getAllHarnesses(
      MatDatepickerInputHarness.with({ selector: '.visit-date input' }),
    );

    // 来店年月日を選び直しただけでは編集中にしない。
    await secondDate.setValue('2026/12/20');
    expect(statuses()).toEqual([
      ['NONE', '未設定'],
      ['NONE', '未設定'],
    ]);

    // 来店年月日には初期値があるため、いずれかの人数を入力すると編集中にする。
    expect(await firstDate.getValue()).toBe('2026/12/21');
    click(firstCard, '女性を1人増やす');
    click(secondCard, '不明を1人増やす');
    expect(statuses()).toEqual([
      ['EDIT', '編集中'],
      ['EDIT', '編集中'],
    ]);
    // 編集中のカードは、左端の帯と来店情報の枠をアクセント色にする。
    expect([firstCard, secondCard].map(card => card.getAttribute('data-action'))).toEqual(['EDIT', 'EDIT']);
    // 削除と同じく、編集中の投稿は削除アイコンを取り消しボタンに切り替える。
    const cardActions = () =>
      Array.from(page.querySelectorAll('.post-card .post-row-action'), button => button.getAttribute('aria-label'));
    expect(cardActions()).toEqual([
      '新宿の店舗の投稿No.12の編集を取り消す',
      '地区未設定の店舗の投稿No.3の編集を取り消す',
    ]);

    // 人数を0に戻すと未設定に戻る。
    click(firstCard, '女性を1人減らす');
    expect(statuses()[0]).toEqual(['NONE', '未設定']);
    expect(cardActions()[0]).toBe('新宿の店舗の投稿No.12を削除');

    // 取り消すと来店年月日を初期値、人数を0に戻し、削除できるようにする。
    click(secondCard, '地区未設定の店舗の投稿No.3の編集を取り消す');
    expect(statuses()[1]).toEqual(['NONE', '未設定']);
    expect(await secondDate.getValue()).toBe('2026/12/21');
    expect(Array.from(secondCard.querySelectorAll('output'), output => output.textContent?.trim())).toEqual([
      '0',
      '0',
      '0',
    ]);
    expect(cardActions()[1]).toBe('地区未設定の店舗の投稿No.3を削除');
  });

  it('marks a post as deleted with a strikethrough and gray card, and switches to an undo button', async () => {
    localStorage.setItem(storeRegionStorageKey, '関東');
    const { page, fixture, loader, respond } = mount();
    respond('2026-12-21', [kantoPost, unknownRegionPost]);
    const deletedCards = () =>
      Array.from(page.querySelectorAll('.post-card'), card => card.classList.contains('post-deleted'));
    const actions = () => Array.from(page.querySelectorAll<HTMLButtonElement>('.post-card .post-row-action'));
    const labels = () => actions().map(button => button.getAttribute('aria-label'));
    // 店舗名の左に、投稿に設定した操作のアイコンを置く。
    const actionStatuses = () =>
      Array.from(page.querySelectorAll('.post-card-header > .post-action-status:first-child'), icon => [
        icon.getAttribute('data-action'),
        icon.getAttribute('aria-label'),
      ]);
    const click = (index: number) => {
      actions()[index].click();
      fixture.detectChanges();
    };
    expect(deletedCards()).toEqual([false, false]);
    expect(actionStatuses()).toEqual([
      ['NONE', '未設定'],
      ['NONE', '未設定'],
    ]);

    click(1);
    expect(actionStatuses()).toEqual([
      ['NONE', '未設定'],
      ['DELETE', '削除設定'],
    ]);
    // グレーの背景はカード全体に付け、左端の帯を削除の色にする。
    expect(deletedCards()).toEqual([false, true]);
    expect(Array.from(page.querySelectorAll('.post-card'), card => card.getAttribute('data-action'))).toEqual([
      'NONE',
      'DELETE',
    ]);
    // 押した投稿の削除アイコンは、取り消しボタンに切り替える。
    expect(labels()).toEqual(['新宿の店舗の投稿No.12を削除', '地区未設定の店舗の投稿No.3の削除を取り消す']);
    expect(actions().map(button => button.matches('[appListUndo].list-row-action'))).toEqual([false, true]);
    const card = page.querySelectorAll('.post-card')[1];
    // 取り消し線は投稿時間・投稿者名と投稿内容に引き、店舗名には引かない。
    for (const selector of ['time', '.post-time-note', '.post-author', '.post-title', '.post-content']) {
      const style = getComputedStyle(card.querySelector(selector)!);
      expect(style.textDecorationLine).toBe('line-through');
      expect(style.textDecorationThickness).toBe('2px');
    }
    expect(getComputedStyle(card.querySelector('.store-link')!).textDecorationLine).toBe('none');
    // 取り消しボタンは、ホバーしなくても表示して押せるようにする。
    expect(actions().map(button => getComputedStyle(button).opacity)).toEqual(['0', '1']);

    click(1);
    expect(deletedCards()).toEqual([false, false]);
    expect(actionStatuses().map(([action]) => action)).toEqual(['NONE', 'NONE']);
    expect(labels()).toEqual(['新宿の店舗の投稿No.12を削除', '地区未設定の店舗の投稿No.3を削除']);

    // 一覧を取得し直したら印を外す。
    click(0);
    expect(deletedCards()).toEqual([true, false]);
    await (await loader.getHarness(MatButtonHarness.with({ text: '表示' }))).click();
    respond('2026-12-21', [kantoPost, unknownRegionPost]);
    expect(deletedCards()).toEqual([false, false]);
  });

  it('enables bulk save while posts are marked and deletes the marked posts after confirmation', async () => {
    localStorage.setItem(storeRegionStorageKey, '関東');
    const { page, fixture, http, loader, respond, cards } = mount();
    respond('2026-12-21', [kantoPost, unknownRegionPost]);
    const save = await loader.getHarness(MatButtonHarness.with({ text: '一括保存' }));
    const mark = (index: number) => {
      page.querySelectorAll<HTMLButtonElement>('.post-card .post-row-action')[index].click();
      fixture.detectChanges();
    };
    expect(await save.isDisabled()).toBe(true);

    mark(0);
    expect(await save.isDisabled()).toBe(false);
    mark(0);
    expect(await save.isDisabled()).toBe(true);

    mark(0);
    mark(1);
    // キャンセルしたら何も削除しない。
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of(false),
    } as unknown as ReturnType<MatDialog['open']>);
    await save.click();
    expect(open).toHaveBeenCalledExactlyOnceWith(
      DeleteConfirmationDialogComponent,
      expect.objectContaining({
        data: {
          title: '投稿を一括削除',
          name: '削除設定した2件の投稿',
          description: '投稿に紐づく来店情報も削除されます。掲示板の元の投稿は残ります。',
        },
      }),
    );
    http.expectNone({ method: 'DELETE' });

    open.mockReturnValue({ afterClosed: () => of(true) } as unknown as ReturnType<MatDialog['open']>);
    await save.click();
    http.expectOne({ method: 'DELETE', url: `${happingBarsUrl}/store-kanto/posts/post-kanto` }).flush(null);
    http.expectOne({ method: 'DELETE', url: `${happingBarsUrl}/store-unknown/posts/post-unknown` }).flush(null);
    // 削除できたら、表示中の投稿日付で一覧を取得し直して印を外す。
    respond('2026-12-21', [kantoPost]);
    expect(cards().map(card => card[0])).toEqual(['新宿の店舗']);
    expect(page.querySelectorAll('.post-card.post-deleted')).toHaveLength(0);
    expect(await save.isDisabled()).toBe(true);
  });

  /** 1件目の投稿を2026/12/20に来店した男性2人・不明1人の編集中にする。 */
  async function editFirstCard({ page, fixture, loader }: ReturnType<typeof mount>) {
    const firstCard = page.querySelector<HTMLElement>('.post-card')!;
    for (const label of ['男性を1人増やす', '男性を1人増やす', '不明を1人増やす']) {
      firstCard.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click();
    }
    fixture.detectChanges();
    const [visitDate] = await loader.getAllHarnesses(MatDatepickerInputHarness.with({ selector: '.visit-date input' }));
    await visitDate.setValue('2026/12/20');
  }
  const editedVisit = { visitDate: '2026-12-20', maleCount: 2, femaleCount: 0, unknownGenderCount: 1 };

  it('registers the visits of editing posts without confirmation when no post is marked for deletion', async () => {
    localStorage.setItem(storeRegionStorageKey, '関東');
    const mounted = mount();
    const { http, loader, respond } = mounted;
    respond('2026-12-21', [kantoPost, unknownRegionPost]);
    const toasts = spyOnToasts();
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open');
    const save = await loader.getHarness(MatButtonHarness.with({ text: '一括保存' }));
    expect(await save.isDisabled()).toBe(true);

    await editFirstCard(mounted);
    expect(await save.isDisabled()).toBe(false);

    await save.click();
    expect(open).not.toHaveBeenCalled();
    const put = http.expectOne({ method: 'PUT', url: `${happingBarsUrl}/store-kanto/posts/post-kanto/visits` });
    expect(put.request.body).toEqual(editedVisit);
    put.flush(null);
    expect(toasts()).toEqual([['保存に成功しました', 'success-toast']]);
    // 登録した投稿は手動解析になり、解析エラー投稿一覧から外れる。
    respond('2026-12-21', [unknownRegionPost]);
    expect(await save.isDisabled()).toBe(true);
  });

  it('registers editing posts and deletes marked posts at once after confirmation', async () => {
    localStorage.setItem(storeRegionStorageKey, '関東');
    const mounted = mount();
    const { page, fixture, http, loader, respond } = mounted;
    respond('2026-12-21', [kantoPost, unknownRegionPost]);
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of(true),
    } as unknown as ReturnType<MatDialog['open']>);
    await editFirstCard(mounted);
    page.querySelectorAll<HTMLButtonElement>('.post-card .post-row-action')[1].click();
    fixture.detectChanges();

    const save = await loader.getHarness(MatButtonHarness.with({ text: '一括保存' }));
    await save.click();
    expect(open.mock.calls[0][1]?.data).toEqual({
      title: '投稿を一括削除',
      name: '削除設定した1件の投稿',
      description:
        '投稿に紐づく来店情報も削除されます。掲示板の元の投稿は残ります。編集中の1件の投稿は、来店情報を登録します。',
    });
    http
      .expectOne({ method: 'PUT', url: `${happingBarsUrl}/store-kanto/posts/post-kanto/visits` })
      .flush(null, { status: 500, statusText: 'Error' });
    http.expectOne({ method: 'DELETE', url: `${happingBarsUrl}/store-unknown/posts/post-unknown` }).flush(null);
    fixture.detectChanges();
    // 失敗した投稿があれば、入力と印を残してやり直せるようにする。
    expect(page.querySelector('[role="alert"]')?.textContent).toContain(
      '保存できなかった投稿があります。もう一度お試しください。',
    );
    expect(
      Array.from(page.querySelectorAll('.post-card .post-action-status'), icon => icon.getAttribute('data-action')),
    ).toEqual(['EDIT', 'DELETE']);

    await save.click();
    const put = http.expectOne({ method: 'PUT', url: `${happingBarsUrl}/store-kanto/posts/post-kanto/visits` });
    expect(put.request.body).toEqual(editedVisit);
    put.flush(null);
    http
      .expectOne({ method: 'DELETE', url: `${happingBarsUrl}/store-unknown/posts/post-unknown` })
      .flush(null, { status: 404, statusText: 'Not Found' });
    respond('2026-12-21', []);
    expect(page.querySelectorAll('.post-card')).toHaveLength(0);
  });

  it('deletes marked posts that are hidden by switching the region and shows a toast', async () => {
    localStorage.setItem(storeRegionStorageKey, '関東');
    const { page, fixture, http, loader, respond, cards } = mount();
    respond('2026-12-21', [kantoPost, unknownRegionPost]);
    const toasts = spyOnToasts();
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of(true),
    } as unknown as ReturnType<MatDialog['open']>);
    page.querySelector<HTMLButtonElement>('.post-card .post-row-action')!.click();
    fixture.detectChanges();

    const [kansai] = await (await loader.getHarness(MatButtonToggleGroupHarness)).getToggles({ text: '関西' });
    await kansai.check();
    expect(cards().map(card => card[0])).toEqual(['地区未設定の店舗']);
    const save = await loader.getHarness(MatButtonHarness.with({ text: '一括保存' }));
    expect(await save.isDisabled()).toBe(false);

    await save.click();
    expect(open.mock.calls[0][1]?.data).toEqual(expect.objectContaining({ name: '削除設定した1件の投稿' }));
    http.expectOne({ method: 'DELETE', url: `${happingBarsUrl}/store-kanto/posts/post-kanto` }).flush(null);
    expect(toasts()).toEqual([['削除に成功しました', 'success-toast']]);
    respond('2026-12-21', [unknownRegionPost]);
  });

  it('keeps the marks and shows an error when some posts cannot be deleted', async () => {
    localStorage.setItem(storeRegionStorageKey, '関東');
    const { page, fixture, http, loader, respond } = mount();
    respond('2026-12-21', [kantoPost, unknownRegionPost]);
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of(true),
    } as unknown as ReturnType<MatDialog['open']>);
    for (const button of Array.from(page.querySelectorAll<HTMLButtonElement>('.post-card .post-row-action')))
      button.click();
    fixture.detectChanges();

    const save = await loader.getHarness(MatButtonHarness.with({ text: '一括保存' }));
    await save.click();
    http.expectOne(`${happingBarsUrl}/store-kanto/posts/post-kanto`).flush(null, { status: 500, statusText: 'Error' });
    http.expectOne(`${happingBarsUrl}/store-unknown/posts/post-unknown`).flush(null);
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain(
      '削除できなかった投稿があります。もう一度お試しください。',
    );
    expect(page.querySelectorAll('.post-card.post-deleted')).toHaveLength(2);

    // やり直したときは、削除済みで見つからない投稿も削除できたものとして扱う。
    await save.click();
    http.expectOne(`${happingBarsUrl}/store-kanto/posts/post-kanto`).flush(null);
    http
      .expectOne(`${happingBarsUrl}/store-unknown/posts/post-unknown`)
      .flush(null, { status: 404, statusText: 'Not Found' });
    respond('2026-12-21', []);
    expect(page.textContent).toContain('2026/12/21の関東の解析エラー投稿はありません。');
  });

  it('loads the selected post date only when the show button is pressed and retries after a failure', async () => {
    const { http, loader, page, fixture, respond, cards } = mount();
    respond('2026-12-21', [unknownRegionPost]);

    await (await loader.getHarness(MatDatepickerInputHarness)).setValue('2026/12/15');
    http.expectNone(req => req.url === analysisErrorPostsUrl);
    expect(cards()).toHaveLength(1);

    const show = await loader.getHarness(MatButtonHarness.with({ text: '表示' }));
    await show.click();
    http.expectOne(`${analysisErrorPostsUrl}?date=2026-12-15`).flush(null, { status: 500, statusText: 'Error' });
    // 投稿を取得できなければ、場所マスタの取得も取り消す。
    expect(http.expectOne(locationsUrl).cancelled).toBe(true);
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('解析エラー投稿一覧を取得できませんでした。');

    await show.click();
    respond('2026-12-15', []);
    expect(page.textContent).toContain('2026/12/15の関西の解析エラー投稿はありません。');
  });

  it('shares the selected region with the store list', async () => {
    localStorage.setItem(storeRegionStorageKey, '関東');
    const first = mount();
    first.respond('2026-12-21', []);
    expect(await checkedRegion(first.loader)).toBe('関東');

    const [kansai] = await (await first.loader.getHarness(MatButtonToggleGroupHarness)).getToggles({ text: '関西' });
    await kansai.check();
    expect(localStorage.getItem(storeRegionStorageKey)).toBe('関西');
    first.fixture.destroy();

    const second = mount();
    second.respond('2026-12-21', []);
    expect(await checkedRegion(second.loader)).toBe('関西');
  });
});
