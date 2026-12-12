import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ExcludedAuthorsComponent } from './excluded-authors';

describe('ExcludedAuthorsComponent', () => {
  const url = '/api/admin/happing-bars/store-a/excluded-authors';
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  function open(selected: string[]) {
    const fixture = TestBed.createComponent(ExcludedAuthorsComponent);
    fixture.componentRef.setInput('storeId', 'store-a');
    fixture.detectChanges();
    http.expectOne(url).flush({ selected, candidates: ['公式', '店長'] });
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    const field = page.querySelector('input')!;
    const chips = () => Array.from(page.querySelectorAll('mat-chip-row'), row => row.textContent.trim());
    function type(value: string) {
      field.value = value;
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }
    function enter(isComposing = false) {
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing, cancelable: true }));
      fixture.detectChanges();
    }
    return { fixture, page, field, chips, type, enter };
  }

  it('adds a new name on Enter, reopens with both names and removes one', () => {
    const editor = open(['店長']);
    editor.type(' スタッフ ');
    editor.enter(true);
    http.expectNone(url);
    editor.enter();
    const save = http.expectOne({ method: 'PATCH', url });
    expect(save.request.body).toEqual({ name: 'スタッフ', excluded: true });
    save.flush(null);
    editor.fixture.detectChanges();
    expect(editor.field.value).toBe('');
    expect(editor.chips()).toHaveLength(2);
    editor.fixture.destroy();

    const reopened = open(['スタッフ', '店長']);
    expect(reopened.chips()).toHaveLength(2);
    reopened.page.querySelector<HTMLButtonElement>('[aria-label="スタッフの除外を解除"]')!.click();
    const remove = http.expectOne(url);
    expect(remove.request.body).toEqual({ name: 'スタッフ', excluded: false });
    remove.flush(null);
    reopened.fixture.detectChanges();
    expect(reopened.chips()).toHaveLength(1);
    expect(reopened.chips()[0]).toContain('店長');
  });

  it('filters the dropdown and saves a selected candidate', async () => {
    const editor = open(['店長']);
    editor.field.focus();
    editor.type('公');
    await editor.fixture.whenStable();
    const options = document.querySelectorAll('mat-option');
    expect(options).toHaveLength(1);
    (options[0] as HTMLElement).click();
    const request = http.expectOne(url);
    expect(request.request.body).toEqual({ name: '公式', excluded: true });
    request.flush(null);
    editor.fixture.detectChanges();
    expect(editor.chips()).toHaveLength(2);
  });

  it('rejects invalid and duplicate names and keeps the input after a failed save', () => {
    const editor = open(['店長']);
    for (const name of ['　', 'あ'.repeat(33), '店長']) {
      editor.type(name);
      editor.enter();
      http.expectNone(url);
    }
    editor.type('新人');
    editor.enter();
    http.expectOne(url).flush(null, { status: 500, statusText: 'Error' });
    editor.fixture.detectChanges();
    expect(editor.field.value).toBe('新人');
    expect(editor.chips()).toHaveLength(1);
    expect(editor.page.querySelector('[role="alert"]')?.textContent).toContain('保存できません');
  });
});
