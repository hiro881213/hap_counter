import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { locationsUrl } from '../../shared/location-catalog';
import { district, prefecture, region, ueno } from '../../testing/location-fixtures';
import { analysisErrorPostsUrl } from '../analysis-error-posts/analysis-error-post';
import { happingBarsUrl } from '../store-list/store-record';
import { visitSummariesUrl } from '../store-visitor-summary/store-visit-summary';
import { AdminHomeComponent } from './admin-home';

describe('AdminHomeComponent', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-24T05:00:00+09:00'));
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    vi.useRealTimers();
  });

  function mount() {
    const fixture = TestBed.createComponent(AdminHomeComponent);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    const http = TestBed.inject(HttpTestingController);
    const request = (url: string) => http.expectOne(req => req.url === url);
    const requests = {
      stores: request(happingBarsUrl),
      locations: request(locationsUrl),
      posts: request(analysisErrorPostsUrl),
      visits: request(visitSummariesUrl),
    };
    const text = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, '');
    const card = (url: string) => page.querySelector(`a[href="${url}"]`)?.closest('section');
    const overview = (url: string) => text(card(url)?.querySelector('.menu-overview'));
    return { fixture, page, requests, text, card, overview };
  }

  it('全画面へのリンクを、件数の取得を待たずに表示する', () => {
    const { page, requests, card, overview } = mount();
    expect(page.querySelector('h1')?.textContent).toBe('管理ホーム');
    expect(Array.from(page.querySelectorAll('nav a'), link => link.getAttribute('href'))).toEqual([
      '/store-visitor-summary',
      '/stores',
      '/analysis-error-posts',
      '/locations',
      '/db-tables',
    ]);
    expect(overview('/stores')).toBe('—読み込み中…');
    expect(card('/stores')?.getAttribute('aria-busy')).toBe('true');
    expect(card('/db-tables')?.querySelector('.menu-overview')).toBeNull();
    expect(card('/db-tables')?.getAttribute('aria-busy')).toBe('false');
    for (const request of Object.values(requests)) request.flush([]);
  });

  it('全店舗の来店人数と、店舗・解析エラー・地区の件数を表示する', () => {
    const { fixture, page, requests, text, card, overview } = mount();
    expect(requests.visits.request.params.get('from')).toBe('2026-12-17');
    expect(requests.visits.request.params.get('to')).toBe('2026-12-23');
    expect(requests.posts.request.params.get('date')).toBe('2026-12-24');

    requests.visits.flush([
      { storeId: 'a', visitDate: '2026-12-19', maleCount: 600, femaleCount: 400, unknownGenderCount: 0 },
      { storeId: 'b', visitDate: '2026-12-19', maleCount: 0, femaleCount: 0, unknownGenderCount: 200 },
      { storeId: 'a', visitDate: '2026-12-23', maleCount: 100, femaleCount: 200, unknownGenderCount: 0 },
    ]);
    requests.stores.flush([
      { id: 'a', name: '店舗A', bbsAnalysisEnabled: true, bbsAnalyticsStatus: 'SUCCESS' },
      { id: 'b', name: '店舗B', bbsAnalysisEnabled: false, bbsAnalyticsStatus: 'ERROR' },
    ]);
    requests.posts.flush([]);
    requests.locations.flush([region, prefecture, district, ueno]);
    fixture.detectChanges();

    expect(text(page.querySelector('.visits-total'))).toBe('1,500人');
    expect(Array.from(page.querySelectorAll('.visits-days li'), text)).toEqual([
      '12/17(木)0人',
      '12/18(金)0人',
      '12/19(土)1,200人',
      '12/20(日)0人',
      '12/21(月)0人',
      '12/22(火)0人',
      '12/23(水)300人',
    ]);
    expect(page.querySelector('app-chart [role="img"]')?.getAttribute('aria-label')).toBe(
      '日付ごとの来店人数の棒グラフ',
    );
    expect(overview('/stores')).toBe('2店舗BBS解析が有効1店舗');
    expect(overview('/analysis-error-posts')).toBe('0件今日の投稿');
    expect(overview('/locations')).toBe('2地区登録済みの地区');
    expect(card('/stores')?.querySelector('.menu-alert')).toBeNull();
    expect(page.querySelector('.menu-alert')).toBeNull();
  });

  it('BBS解析に失敗した店舗と、解析エラーの投稿があるときは目立たせる', () => {
    const { fixture, requests, card, overview } = mount();
    requests.stores.flush([{ id: 'a', name: '店舗A', bbsAnalysisEnabled: true, bbsAnalyticsStatus: 'ERROR' }]);
    requests.posts.flush([{ id: 'post' }]);
    requests.locations.flush([]);
    requests.visits.flush([]);
    fixture.detectChanges();

    expect(overview('/stores')).toBe('1店舗BBS解析に失敗1店舗');
    expect(overview('/analysis-error-posts')).toBe('1件今日の投稿');
    expect(card('/stores')?.querySelector('.menu-alert')).not.toBeNull();
    expect(card('/analysis-error-posts')?.querySelector('.menu-alert')).not.toBeNull();
    expect(card('/locations')?.querySelector('.menu-alert')).toBeNull();
  });

  it('一部の取得に失敗しても、ほかの件数とリンクを表示する', () => {
    const { fixture, page, requests, overview } = mount();
    requests.visits.flush(null, { status: 500, statusText: 'Server Error' });
    requests.stores.flush(null, { status: 500, statusText: 'Server Error' });
    requests.posts.flush([]);
    requests.locations.flush([district]);
    fixture.detectChanges();

    expect(page.querySelector('.visits-message')?.textContent).toBe('来店人数を取得できませんでした。');
    expect(overview('/stores')).toBe('—取得できませんでした');
    expect(overview('/locations')).toBe('1地区登録済みの地区');
    expect(page.querySelectorAll('nav a')).toHaveLength(5);
  });
});
