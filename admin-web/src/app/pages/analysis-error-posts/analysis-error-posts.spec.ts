import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { MatButtonToggleGroupHarness } from '@angular/material/button-toggle/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatDatepickerInputHarness } from '@angular/material/datepicker/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { storeRegionStorageKey } from '../store-list/store-region';
import { AnalysisErrorPostsComponent } from './analysis-error-posts';

describe('AnalysisErrorPostsComponent', () => {
  afterEach(() => {
    localStorage.removeItem(storeRegionStorageKey);
    vi.useRealTimers();
  });

  function mount() {
    const fixture = TestBed.createComponent(AnalysisErrorPostsComponent);
    fixture.detectChanges();
    return { fixture, page: fixture.nativeElement as HTMLElement };
  }

  async function checkedRegion(fixture: ReturnType<typeof mount>['fixture']) {
    const group = await TestbedHarnessEnvironment.loader(fixture).getHarness(MatButtonToggleGroupHarness);
    const [checked] = await group.getToggles({ checked: true });
    return checked.getText();
  }

  it('shows the title with the Kansai and Kanto region toggle next to it, Kansai selected by default', async () => {
    const { fixture, page } = mount();

    expect(page.querySelector('.list-heading > h1')?.textContent).toBe('解析エラー投稿リスト');
    expect(page.querySelector('.list-heading > .region-toggle')).not.toBeNull();
    const group = await TestbedHarnessEnvironment.loader(fixture).getHarness(MatButtonToggleGroupHarness);
    const toggles = await group.getToggles();
    expect(await Promise.all(toggles.map(toggle => toggle.getText()))).toEqual(['関西', '関東']);
    expect(await checkedRegion(fixture)).toBe('関西');
  });

  it('shares the selected region with the store list', async () => {
    localStorage.setItem(storeRegionStorageKey, '関東');
    const first = mount();
    expect(await checkedRegion(first.fixture)).toBe('関東');

    const group = await TestbedHarnessEnvironment.loader(first.fixture).getHarness(MatButtonToggleGroupHarness);
    const [kansai] = await group.getToggles({ text: '関西' });
    await kansai.check();
    expect(localStorage.getItem(storeRegionStorageKey)).toBe('関西');
    first.fixture.destroy();

    expect(await checkedRegion(mount().fixture)).toBe('関西');
  });

  it('places the post date picker and the disabled bulk save button at the right end', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-21T04:59:59+09:00'));
    const { fixture, page } = mount();
    const loader = TestbedHarnessEnvironment.loader(fixture);

    expect(page.querySelector('.page-header > .list-actions .post-date')).not.toBeNull();
    const input = await loader.getHarness(MatDatepickerInputHarness);
    // 投稿日付は日本時間の5:00に切り替わるため、4:59:59は前日になる。
    expect(await input.getValue()).toBe('2026/12/20');
    expect(await input.hasCalendar()).toBe(true);

    const save = await loader.getHarness(MatButtonHarness.with({ text: '一括保存', ancestor: '.list-actions' }));
    expect(await save.isDisabled()).toBe(true);
  });
});
