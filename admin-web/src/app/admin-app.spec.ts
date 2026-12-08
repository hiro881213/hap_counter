import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatMenuHarness } from '@angular/material/menu/testing';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { AdminAppComponent } from './admin-app';
import { adminRoutes } from './admin.routes';

describe('AdminAppComponent', () => {
  it('navigates from home to the store list and omits the current page from the menu', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(adminRoutes), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(AdminAppComponent);
    fixture.detectChanges();

    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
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
    await menu.open();
    expect(await menu.getItems({ text: /店舗一覧/ })).toHaveLength(0);
    expect(await menu.getItems({ text: /管理ホーム/ })).toHaveLength(1);
    http.verify();
  });

  it('opens the selected store’s BBS detail and returns from the back arrow', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(adminRoutes), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(AdminAppComponent);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    const router = TestBed.inject(Router);
    const http = TestBed.inject(HttpTestingController);
    const stores = [
      { id: 'store-a', name: '店舗A' },
      { id: 'store-b', name: '店舗B', hpBbsUrl: 'https://example.org/bbs' },
    ];

    await router.navigateByUrl('/stores');
    fixture.detectChanges();
    http.expectOne('/api/admin/happing-bars').flush(stores);
    http.expectOne('/api/admin/locations').flush([]);
    fixture.detectChanges();

    const row = page.querySelectorAll<HTMLTableRowElement>('tbody tr')[1];
    expect(row.querySelector('a.store-detail-link')?.getAttribute('href')).toBe('/stores/store-b/bbs-analysis');
    row.cells[1].click();
    await fixture.whenStable();
    fixture.detectChanges();
    http.expectOne('/api/admin/happing-bars').flush(stores);
    fixture.detectChanges();

    expect(router.url).toBe('/stores/store-b/bbs-analysis');
    const backLink = page.querySelector<HTMLAnchorElement>('main .page-header a[aria-label="店舗一覧に戻る"]')!;
    expect(backLink.querySelector('svg')).not.toBeNull();
    expect(backLink.textContent?.trim()).toBe('');
    expect(backLink.nextElementSibling?.textContent).toBe('店舗BBS解析詳細');
    expect(page.querySelector('main h2')?.textContent).toBe('店舗B');
    expect(page.querySelector('main')?.textContent).not.toContain(stores[1].hpBbsUrl);

    backLink.click();
    await fixture.whenStable();
    fixture.detectChanges();
    http.expectOne('/api/admin/happing-bars').flush(stores);
    http.expectOne('/api/admin/locations').flush([]);
    fixture.detectChanges();

    expect(router.url).toBe('/stores');
    expect(page.querySelector('main h1')?.textContent).toBe('店舗一覧');
    http.verify();
  });
});
