import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatRadioButtonHarness } from '@angular/material/radio/testing';
import { describe, expect, it, vi } from 'vitest';
import type { LocationInfo } from '../../../shared/location-catalog';
import { prefecture, region } from '../../../testing/location-fixtures';
import { AddLocationDialogComponent } from './add-location-dialog';

function mount(regions: readonly LocationInfo[], prefectures: readonly LocationInfo[]) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: MAT_DIALOG_DATA,
        useValue: { regions: signal(regions), prefectures: signal(prefectures), loadFailed: signal(false) },
      },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(AddLocationDialogComponent);
  fixture.detectChanges();
  const form: HTMLFormElement = fixture.nativeElement.querySelector('form');
  const loader = TestbedHarnessEnvironment.loader(fixture);
  return { close, form, radio: (label: string) => loader.getHarness(MatRadioButtonHarness.with({ label })), loader };
}

function fill(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('AddLocationDialogComponent', () => {
  it('automatically selects the only available category if no regions exist', async () => {
    const { radio, form, close } = mount([], []);
    expect(await (await radio('地方')).isChecked()).toBe(true);
    expect(await (await radio('都道府県')).isDisabled()).toBe(true);
    expect(await (await radio('地区')).isDisabled()).toBe(true);

    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(close).not.toHaveBeenCalled();

    const [name, identifier] = form.querySelectorAll<HTMLInputElement>('input[required]');
    fill(name, '関東');
    fill(identifier, 'Kanto');
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(close).toHaveBeenCalledWith({ name: '関東', identifier: 'Kanto' });
  });

  it('allows a prefecture but not a district until a prefecture exists', async () => {
    const { radio } = mount([region], []);
    expect(await (await radio('都道府県')).isDisabled()).toBe(false);
    expect(await (await radio('地区')).isDisabled()).toBe(true);
  });

  it('returns the parent category IDs when a district is submitted', async () => {
    const { radio, form, loader, close } = mount([region], [prefecture]);
    await (await radio('地区')).check();
    const [regionInput, prefectureInput] = await loader.getAllHarnesses(MatAutocompleteHarness);
    await regionInput.enterText('関');
    await regionInput.selectOption({ text: '関東' });
    await prefectureInput.enterText('東京');
    await prefectureInput.selectOption({ text: '東京都' });

    const [name, identifier] = form.querySelectorAll<HTMLInputElement>('input[required]');
    fill(name, '新宿');
    fill(identifier, 'Shinjuku');
    form.dispatchEvent(new Event('submit', { cancelable: true }));

    expect(close).toHaveBeenCalledWith({
      name: '新宿',
      identifier: 'Shinjuku',
      majorCategoryId: region.majorCategoryId,
      middleCategoryId: prefecture.middleCategoryId,
    });
  });
});
