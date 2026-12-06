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
});
