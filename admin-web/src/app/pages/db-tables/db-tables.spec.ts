import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DbTablesComponent, dbTablesUrl } from './db-tables';

describe('DbTablesComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  function mount() {
    const fixture = TestBed.createComponent(DbTablesComponent);
    fixture.detectChanges();
    const request = TestBed.inject(HttpTestingController).expectOne(dbTablesUrl);
    return { fixture, page: fixture.nativeElement as HTMLElement, request };
  }

  it('取得したテーブル名を一覧にし、選んだテーブル名を表示する', async () => {
    const { fixture, request } = mount();
    const select = await TestbedHarnessEnvironment.loader(fixture).getHarness(MatSelectHarness);
    expect(await select.isDisabled()).toBe(true);

    request.flush(['happing_bar_info', 'location_master']);
    expect(await select.isDisabled()).toBe(false);
    expect(await select.isEmpty()).toBe(true);
    await select.open();
    const options = await select.getOptions();
    expect(await Promise.all(options.map(option => option.getText()))).toEqual(['happing_bar_info', 'location_master']);
    await options[1].click();
    expect(await select.getValueText()).toBe('location_master');
  });

  it('取得に失敗したときは、セレクトボックスの代わりに知らせる', () => {
    const { fixture, page, request } = mount();
    request.flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toBe('テーブル名を取得できませんでした。');
    expect(page.querySelector('mat-select')).toBeNull();
  });
});
