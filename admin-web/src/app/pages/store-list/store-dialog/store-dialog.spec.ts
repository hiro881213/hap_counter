import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatInputHarness } from '@angular/material/input/testing';
import { MatMenuHarness } from '@angular/material/menu/testing';
import { MatRadioGroupHarness } from '@angular/material/radio/testing';
import { MatSlideToggleHarness } from '@angular/material/slide-toggle/testing';
import { describe, expect, it, vi } from 'vitest';
import { district, prefecture, region } from '../../../testing/location-fixtures';
import { buildStoreLocations } from '../store-locations';
import { StoreDialogComponent, type StoreDialogData } from './store-dialog';

function mount(data: StoreDialogData) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(StoreDialogComponent);
  fixture.detectChanges();
  const page: HTMLElement = fixture.nativeElement;
  const form = page.querySelector('form')!;
  return { page, close, form, fixture, loader: TestbedHarnessEnvironment.loader(fixture) };
}

describe('StoreDialogComponent', () => {
  it.each([
    { mode: '追加', store: undefined },
    { mode: '更新', store: { name: '既存店舗', hpBbsUrl: 'https://example.org/bbs' } },
  ])('$modeでBBS URLの疎通確認結果を表示する', async ({ store }) => {
    const { page, loader, fixture, close } = mount({
      locations: buildStoreLocations([region, prefecture, district]),
      store,
    });
    const http = TestBed.inject(HttpTestingController);
    const input = await loader.getHarness(MatInputHarness.with({ selector: '[name="hpBbsUrl"]' }));
    const button = page.querySelector<HTMLButtonElement>('.bbs-url-check')!;

    if (!store) await input.setValue('https://example.org/bbs');
    const save = page.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const message = () => page.querySelector('.bbs-url-status')?.textContent;
    expect(save.disabled).toBe(!store);
    expect(message()).toBe(store ? '' : '疎通確認が必要です');
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-label')).toBe('疎通確認中');
    expect(message()).toBe('接続を確認しています…');
    const first = http.expectOne('/batch-api/check-bbs-url');
    expect(first.request.method).toBe('POST');
    expect(first.request.body).toEqual({ url: 'https://example.org/bbs' });
    first.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(button.classList.contains('bbs-url-success')).toBe(true);
    expect(message()).toBe('接続できました');
    if (store) expect(save.disabled).toBe(false);

    button.click();
    http.expectOne('/batch-api/check-bbs-url').flush(null, { status: 422, statusText: 'Unprocessable Content' });
    fixture.detectChanges();
    expect(button.classList.contains('bbs-url-error')).toBe(true);
    expect(button.getAttribute('aria-label')).toBe('疎通確認失敗');
    expect(message()).toBe('接続できませんでした');
    expect(save.disabled).toBe(!store);

    await input.setValue('https://example.net/bbs');
    expect(save.disabled).toBe(true);
    expect(button.getAttribute('aria-label')).toBe('疎通確認');
    expect(message()).toBe('疎通確認が必要です');
    expect(close).not.toHaveBeenCalled();
    http.verify();
  });

  it('保存後に店舗を開き直して更新した値と文字数制限を確認する', async () => {
    const locations = buildStoreLocations([region, prefecture, district]);
    const { loader, form, close, fixture } = mount({
      locations,
      store: { name: '旧店舗', locationId: district.identifierId },
    });
    const name = await loader.getHarness(MatInputHarness.with({ selector: '[name="name"]' }));
    const save = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const fullName = '𠮷'.repeat(64);
    await name.setValue(fullName + '字');
    expect(save.disabled).toBe(true);
    await name.setValue(' ' + fullName + ' ');
    await (
      await loader.getHarness(MatInputHarness.with({ selector: '[name="hpHomeUrl"]' }))
    ).setValue('https://example.org');
    save.click();
    expect(close).toHaveBeenCalledWith(expect.objectContaining({ name: fullName, hpHomeUrl: 'https://example.org' }));
    fixture.destroy();
    TestBed.resetTestingModule();
    const reopened = mount({ locations, store: close.mock.calls[0][0] });
    expect(reopened.form.querySelector<HTMLInputElement>('[name="name"]')!.value).toBe(fullName);
    expect(reopened.form.querySelector<HTMLInputElement>('[name="hpHomeUrl"]')!.value).toBe('https://example.org');
    expect(reopened.form.querySelector('.location-picker-value')?.textContent?.trim()).toBe('関東 / 東京都 / 新宿');
  });

  it('見出しに追加時は説明を、更新時は店舗名を表示し、場所の必須の印は追加時だけ付ける', () => {
    const texts = (page: HTMLElement) =>
      ['h2', '.store-dialog-heading p', '.location-picker-label'].map(selector =>
        page.querySelector(selector)?.textContent?.trim(),
      );
    expect(texts(mount({ locations: null }).page)).toEqual([
      '店舗追加',
      '店舗の情報と掲示板の設定を登録します',
      '場所 *',
    ]);
    TestBed.resetTestingModule();
    expect(texts(mount({ locations: null, store: { name: '既存店舗' } }).page)).toEqual([
      '店舗更新',
      '既存店舗',
      '場所',
    ]);
  });

  it('cancels the pending check when the URL changes', async () => {
    const { page, loader } = mount({ locations: null });
    const http = TestBed.inject(HttpTestingController);
    const input = await loader.getHarness(MatInputHarness.with({ selector: '[name="hpBbsUrl"]' }));
    await input.setValue('https://example.org/bbs');
    page.querySelector<HTMLButtonElement>('.bbs-url-check')!.click();
    const request = http.expectOne('/batch-api/check-bbs-url');

    await input.setValue('https://example.net/bbs');
    expect(request.cancelled).toBe(true);
    http.verify();
  });

  it('validates the store identifier and returns it with the selected district ID', async () => {
    const { form, loader, close, fixture } = mount({ locations: buildStoreLocations([region, prefecture, district]) });
    const http = TestBed.inject(HttpTestingController);
    const save = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const check = form.querySelector<HTMLButtonElement>('.bbs-url-check')!;
    await (await loader.getHarness(MatInputHarness.with({ selector: '[name="name"]' }))).setValue(' 確認店舗 ');
    expect(form.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);

    const menu = await loader.getHarness(MatMenuHarness);
    await menu.clickItem({ text: '関東' }, { text: '東京都' }, { text: '新宿' });
    expect(form.querySelector('.location-picker-value')?.textContent?.trim()).toBe('関東 / 東京都 / 新宿');
    const homeUrl = await loader.getHarness(MatInputHarness.with({ selector: '[name="hpHomeUrl"]' }));
    const bbsUrl = await loader.getHarness(MatInputHarness.with({ selector: '[name="hpBbsUrl"]' }));
    await homeUrl.setValue('https://example.com');
    expect(save.disabled).toBe(false);
    const identifier = await loader.getHarness(MatInputHarness.with({ selector: '[name="identifier"]' }));
    await identifier.setValue('Store/01');
    expect(save.disabled).toBe(true);
    await identifier.setValue('Store_A-01');
    expect(save.disabled).toBe(false);

    await bbsUrl.setValue('https://example.com/bbs');
    expect(save.disabled).toBe(true);
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(close).not.toHaveBeenCalled();

    check.click();
    fixture.detectChanges();
    expect(save.disabled).toBe(true);
    http.expectOne('/batch-api/check-bbs-url').flush(null, { status: 422, statusText: 'Unprocessable Content' });
    fixture.detectChanges();
    expect(save.disabled).toBe(true);

    check.click();
    http.expectOne('/batch-api/check-bbs-url').flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(save.disabled).toBe(false);

    await bbsUrl.setValue('https://example.org/bbs');
    expect(save.disabled).toBe(true);
    await bbsUrl.setValue('');
    expect(save.disabled).toBe(false);

    await bbsUrl.setValue('https://example.com/bbs');
    check.click();
    http.expectOne('/batch-api/check-bbs-url').flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    http.verify();
    expect(close).toHaveBeenCalledWith({
      name: '確認店舗',
      identifier: 'Store_A-01',
      locationId: district.identifierId,
      hpHomeUrl: 'https://example.com',
      hpBbsUrl: 'https://example.com/bbs',
    });
  });

  it('shows the existing district and saves a newly selected district when editing', async () => {
    const ueno = {
      ...district,
      identifierId: 'district-ueno',
      minorCategoryId: 'minor-ueno',
      name: '上野',
      identifier: 'Ueno',
    };
    const { page, form, loader, close } = mount({
      locations: buildStoreLocations([region, prefecture, district, ueno]),
      store: {
        name: '既存店舗',
        locationId: district.identifierId,
        hpHomeUrl: 'https://example.com',
        hpBbsUrl: 'https://example.com/bbs',
      },
    });
    const name = await loader.getHarness(MatInputHarness.with({ selector: '[name="name"]' }));
    const homeUrl = await loader.getHarness(MatInputHarness.with({ selector: '[name="hpHomeUrl"]' }));
    const bbsUrl = await loader.getHarness(MatInputHarness.with({ selector: '[name="hpBbsUrl"]' }));
    expect(page.querySelector('h2')?.textContent?.trim()).toBe('店舗更新');
    expect(await name.getValue()).toBe('既存店舗');
    expect(await homeUrl.getValue()).toBe('https://example.com');
    expect(await bbsUrl.getValue()).toBe('https://example.com/bbs');
    expect(form.querySelector('.location-picker-value')?.textContent?.trim()).toBe('関東 / 東京都 / 新宿');

    await name.setValue('   ');
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(close).not.toHaveBeenCalled();
    await name.setValue(' 更新店舗 ');
    await homeUrl.setValue('https://example.org');
    await bbsUrl.setValue('');
    const menu = await loader.getHarness(MatMenuHarness);
    await menu.clickItem({ text: '関東' }, { text: '東京都' }, { text: '上野' });
    expect(form.querySelector('.location-picker-value')?.textContent?.trim()).toBe('関東 / 東京都 / 上野');
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(close).toHaveBeenCalledWith({
      name: '更新店舗',
      locationId: ueno.identifierId,
      hpHomeUrl: 'https://example.org',
      hpBbsUrl: '',
    });
  });

  it('allows renaming without changing the district when the location catalog is unavailable', async () => {
    const { form, loader, close } = mount({
      locations: null,
      store: {
        name: '既存店舗',
        identifier: 'Store_A-01',
        locationId: district.identifierId,
        hpBbsUrl: 'https://example.com/bbs',
      },
    });
    expect(await (await loader.getHarness(MatMenuHarness)).isDisabled()).toBe(true);
    await (await loader.getHarness(MatInputHarness.with({ selector: '[name="name"]' }))).setValue('更新店舗');
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(close).toHaveBeenCalledWith({ name: '更新店舗' });
    const identifier = await loader.getHarness(MatInputHarness.with({ selector: '[name="identifier"]' }));
    expect(await identifier.getValue()).toBe('Store_A-01');
    await identifier.setValue('Store_B-02');
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(close).toHaveBeenLastCalledWith({ name: '更新店舗', identifier: 'Store_B-02' });
  });

  it('投稿タイプを追加時と更新時に選択し、更新では変更したときだけ送信する', async () => {
    const adding = mount({ locations: buildStoreLocations([region, prefecture, district]) });
    const addTypes = await adding.loader.getHarness(MatRadioGroupHarness);
    const labels = await Promise.all((await addTypes.getRadioButtons()).map(button => button.getLabelText()));
    expect(labels).toEqual(['個別投稿型', '返信投稿型']);
    expect(await addTypes.getCheckedValue()).toBe('INDIVIDUAL');
    await (await adding.loader.getHarness(MatInputHarness.with({ selector: '[name="name"]' }))).setValue('新店舗');
    await (
      await adding.loader.getHarness(MatMenuHarness)
    ).clickItem({ text: '関東' }, { text: '東京都' }, { text: '新宿' });
    await addTypes.checkRadioButton({ label: '返信投稿型' });
    adding.form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(adding.close).toHaveBeenCalledWith(expect.objectContaining({ name: '新店舗', postType: 'REPLY' }));
    TestBed.resetTestingModule();

    const editing = mount({ locations: null, store: { name: '既存店舗', postType: 'REPLY' } });
    const editTypes = await editing.loader.getHarness(MatRadioGroupHarness);
    expect(await editTypes.getCheckedValue()).toBe('REPLY');
    editing.form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(editing.close).toHaveBeenLastCalledWith({ name: '既存店舗' });
    await editTypes.checkRadioButton({ label: '個別投稿型' });
    editing.form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(editing.close).toHaveBeenLastCalledWith({ name: '既存店舗', postType: 'INDIVIDUAL' });
  });

  it('sends the BBS analysis toggle when adding and only when it changes when editing', async () => {
    const adding = mount({ locations: buildStoreLocations([region, prefecture, district]) });
    const addToggle = await adding.loader.getHarness(MatSlideToggleHarness);
    expect(await addToggle.getLabelText()).toBe('BBS解析');
    expect(await addToggle.isChecked()).toBe(false);
    await (await adding.loader.getHarness(MatInputHarness.with({ selector: '[name="name"]' }))).setValue('新店舗');
    await (
      await adding.loader.getHarness(MatMenuHarness)
    ).clickItem({ text: '関東' }, { text: '東京都' }, { text: '新宿' });
    await addToggle.toggle();
    adding.form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(adding.close).toHaveBeenCalledWith(
      expect.objectContaining({ name: '新店舗', locationId: district.identifierId, bbsAnalysisEnabled: true }),
    );
    TestBed.resetTestingModule();

    const editing = mount({ locations: null, store: { name: '既存店舗', bbsAnalysisEnabled: true } });
    const editToggle = await editing.loader.getHarness(MatSlideToggleHarness);
    expect(await editToggle.isChecked()).toBe(true);
    editing.form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(editing.close).toHaveBeenLastCalledWith({ name: '既存店舗' });
    await editToggle.toggle();
    editing.form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(editing.close).toHaveBeenLastCalledWith({ name: '既存店舗', bbsAnalysisEnabled: false });
  });
});
