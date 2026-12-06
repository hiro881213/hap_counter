import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatInputHarness } from '@angular/material/input/testing';
import { MatMenuHarness } from '@angular/material/menu/testing';
import { describe, expect, it, vi } from 'vitest';
import { district, prefecture, region } from '../../../testing/location-fixtures';
import { buildStoreLocations } from '../store-locations';
import { StoreDialogComponent, type StoreDialogData } from './store-dialog';

function mount(data: StoreDialogData) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(StoreDialogComponent);
  fixture.detectChanges();
  const page: HTMLElement = fixture.nativeElement;
  const form = page.querySelector('form')!;
  return { page, close, form, loader: TestbedHarnessEnvironment.loader(fixture) };
}

describe('StoreDialogComponent', () => {
  it('requires a district when creating and returns the selected district identifier ID', async () => {
    const { form, loader, close } = mount({ locations: buildStoreLocations([region, prefecture, district]) });
    await (await loader.getHarness(MatInputHarness)).setValue(' 確認店舗 ');
    expect(form.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);

    const menu = await loader.getHarness(MatMenuHarness);
    await menu.clickItem({ text: '関東' }, { text: '東京都' }, { text: '新宿' });
    expect(form.querySelector('.location-picker-value')?.textContent?.trim()).toBe('関東 / 東京都 / 新宿');
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(close).toHaveBeenCalledWith({ name: '確認店舗', locationId: district.identifierId });
  });

  it('shows the existing name for edits and returns only the updated name', async () => {
    const { page, form, loader, close } = mount({ name: '既存店舗' });
    const name = await loader.getHarness(MatInputHarness);
    expect(page.querySelector('h2')?.textContent?.trim()).toBe('店舗更新');
    expect(await name.getValue()).toBe('既存店舗');
    expect(await loader.getAllHarnesses(MatMenuHarness)).toHaveLength(0);

    await name.setValue('   ');
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(close).not.toHaveBeenCalled();
    await name.setValue(' 更新店舗 ');
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(close).toHaveBeenCalledWith({ name: '更新店舗' });
  });
});
