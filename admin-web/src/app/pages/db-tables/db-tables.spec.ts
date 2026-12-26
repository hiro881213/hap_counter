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

  async function mountWithTables() {
    const mounted = mount();
    mounted.request.flush(['happing_bar_info', 'location_master']);
    const select = await TestbedHarnessEnvironment.loader(mounted.fixture).getHarness(MatSelectHarness);
    const columnsRequest = async (table: string) => {
      await select.clickOptions({ text: table });
      return TestBed.inject(HttpTestingController).expectOne(`${dbTablesUrl}/${table}/columns`);
    };
    const rows = () =>
      Array.from(mounted.page.querySelectorAll('tbody tr'), row =>
        Array.from(row.querySelectorAll('td'), cell => cell.textContent),
      );
    return { ...mounted, columnsRequest, rows };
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
    TestBed.inject(HttpTestingController).expectOne(`${dbTablesUrl}/location_master/columns`).flush([]);
  });

  it('選んだテーブルの項目名・型（Enumは値も）・桁数・NULLABLEを表示し、選び直すと入れ替える', async () => {
    const { fixture, page, columnsRequest, rows } = await mountWithTables();
    expect(page.querySelector('table')).toBeNull();
    expect(page.querySelector('.message')?.textContent).toContain('テーブルを選ぶと、項目の一覧を表示します。');

    const stores = await columnsRequest('happing_bar_info');
    expect(page.querySelector('[role="status"]')?.textContent).toBe('読み込み中…');
    stores.flush([
      { name: 'id', type: 'uuid', enumValues: [], nullable: false },
      { name: 'identifier', type: 'character varying', length: 32, enumValues: [], nullable: true },
      { name: 'author_type', type: 'bbs_author_type', enumValues: ['MAN', 'WOMAN'], nullable: false },
    ]);
    fixture.detectChanges();
    expect(Array.from(page.querySelectorAll('th'), cell => cell.textContent)).toEqual([
      '項目名',
      '型',
      '桁数',
      'NULLABLE',
    ]);
    expect(rows()).toEqual([
      ['id', 'uuid', '—', 'NO'],
      ['identifier', 'character varying', '32', 'YES'],
      ['author_type', 'bbs_author_type（MAN, WOMAN）', '—', 'NO'],
    ]);

    expect(Array.from(page.querySelectorAll('.overview-tile'), tile => tile.textContent)).toEqual([
      '項目数3件',
      '必須2件',
      'NULL可1件',
      'Enum1件',
    ]);
    expect(Array.from(page.querySelectorAll('tbody .column-icon'), icon => icon.getAttribute('data-kind'))).toEqual([
      'id',
      'text',
      'enum',
    ]);

    const locations = await columnsRequest('location_master');
    expect(page.querySelector('table')).toBeNull();
    locations.flush([{ name: 'name', type: 'character varying', length: 64, enumValues: [], nullable: false }]);
    fixture.detectChanges();
    expect(rows()).toEqual([['name', 'character varying', '64', 'NO']]);
  });

  it('取得中に別のテーブルを選び直すと、前のテーブルの取得を取りやめる', async () => {
    const { fixture, columnsRequest, rows } = await mountWithTables();
    const stores = await columnsRequest('happing_bar_info');
    const locations = await columnsRequest('location_master');
    expect(stores.cancelled).toBe(true);
    locations.flush([{ name: 'name', type: 'text', enumValues: [], nullable: false }]);
    fixture.detectChanges();
    expect(rows()).toEqual([['name', 'text', '—', 'NO']]);
  });

  it('項目の取得に失敗しても、別のテーブルを選び直せる', async () => {
    const { fixture, page, columnsRequest, rows } = await mountWithTables();
    (await columnsRequest('happing_bar_info')).flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toBe('項目を取得できませんでした。');

    (await columnsRequest('location_master')).flush([{ name: 'name', type: 'text', enumValues: [], nullable: false }]);
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(rows()).toEqual([['name', 'text', '—', 'NO']]);
  });

  it('取得に失敗したときは、セレクトボックスの代わりに知らせる', () => {
    const { fixture, page, request } = mount();
    request.flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toBe('テーブル名を取得できませんでした。');
    expect(page.querySelector('mat-select')).toBeNull();
  });
});
