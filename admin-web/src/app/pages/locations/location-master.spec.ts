import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { district, prefecture, region } from '../../testing/location-fixtures';
import { spyOnToasts } from '../../testing/toast';
import { LocationMasterComponent } from './location-master';

const locationsUrl = '/api/admin/locations';

describe('LocationMasterComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  function mount() {
    const toasts = spyOnToasts();
    const fixture = TestBed.createComponent(LocationMasterComponent);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(locationsUrl).flush([region, prefecture, district]);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    return { fixture, http, page, toasts };
  }

  function click(page: HTMLElement, label: string): void {
    page.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click();
  }

  it('reveals descendants and their store totals when their parent is expanded', () => {
    const { fixture, page } = mount();
    const counts = () => Array.from(page.querySelectorAll('tbody .store-count'), cell => cell.textContent?.trim());
    const places = () =>
      Array.from(page.querySelectorAll('tbody tr'), row =>
        ['.location-name', '.list-subtext', '.location-level'].map(part => row.querySelector(part)?.textContent),
      );

    expect(counts()).toEqual(['3']);
    expect(page.querySelector('.list-count')).toBeNull();
    expect(page.querySelector('button[aria-label="関東を削除"]')).toBeNull();
    click(page, '関東の下位分類を展開');
    fixture.detectChanges();
    expect(counts()).toEqual(['3', '3']);

    click(page, '東京都の下位分類を展開');
    fixture.detectChanges();
    expect(counts()).toEqual(['3', '3', '3']);
    expect(places()).toEqual([
      [region.name, region.identifier, '地方'],
      [prefecture.name, prefecture.identifier, '都道府県'],
      [district.name, district.identifier, '地区'],
    ]);
    expect(page.querySelector('button[aria-label="新宿を削除"]')).not.toBeNull();

    click(page, '関東の下位分類を閉じる');
    fixture.detectChanges();
    expect(counts()).toEqual(['3']);
  });

  it('shows the number of stores and locations above the list', () => {
    const { page } = mount();
    const tiles = Array.from(page.querySelectorAll('.overview-tile'), tile => tile.textContent?.replace(/\s+/g, ''));
    expect(tiles).toEqual(['登録店舗3店舗', '地方1件', '都道府県1件', '地区1件']);
    expect(page.querySelector('.chart-panel h2')?.textContent).toBe('店舗が多い地区');
  });

  it('opens the editor once from the edit button without toggling the row', () => {
    const { fixture, page } = mount();
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of(undefined),
    } as unknown as ReturnType<MatDialog['open']>);

    click(page, '関東を編集');
    fixture.detectChanges();

    expect(open).toHaveBeenCalledOnce();
    expect(open.mock.calls[0]?.[1]?.data).toMatchObject({ location: region });
    expect(page.querySelectorAll('tbody tr')).toHaveLength(1);
  });

  it('opens the editor from a row and updates the name and identifier only', () => {
    const { fixture, page, http, toasts } = mount();
    const changes = { name: '関東地方', identifier: 'KantoRegion' };
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of(changes),
    } as unknown as ReturnType<MatDialog['open']>);

    page.querySelector<HTMLTableRowElement>('tbody tr')!.click();

    expect(open).toHaveBeenCalledOnce();
    expect(open.mock.calls[0]?.[1]?.data).toMatchObject({ location: region });
    const request = http.expectOne({ method: 'PATCH', url: `${locationsUrl}/${region.identifierId}` });
    expect(request.request.body).toEqual(changes);
    request.flush(null, { status: 204, statusText: 'No Content' });
    expect(toasts()).toEqual([['保存に成功しました', 'success-toast']]);
    http.expectOne(locationsUrl).flush([{ ...region, ...changes }, prefecture, district]);
    fixture.detectChanges();
    expect(page.querySelector('tbody tr')?.textContent).toContain(changes.name);
  });

  it('shows progress during a confirmed deletion and displays a conflict on the list', () => {
    const { fixture, page, http, toasts } = mount();
    click(page, '関東の下位分類を展開');
    fixture.detectChanges();
    click(page, '東京都の下位分類を展開');
    fixture.detectChanges();

    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of(true),
    } as unknown as ReturnType<MatDialog['open']>);
    click(page, '新宿を削除');
    fixture.detectChanges();
    expect(page.querySelector('[role="progressbar"]')).not.toBeNull();

    http
      .expectOne({ method: 'DELETE', url: `${locationsUrl}/${district.identifierId}` })
      .flush(null, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(page.querySelector('[role="progressbar"]')).toBeNull();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('削除できません');
    expect(toasts()).toEqual([['削除に失敗しました', 'error-toast']]);
    expect(page.querySelector('button[aria-label="新宿を削除"]')).not.toBeNull();
  });
});
