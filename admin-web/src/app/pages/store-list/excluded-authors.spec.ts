import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { spyOnToasts } from '../../testing/toast';
import { ExcludedAuthorsComponent } from './excluded-authors';

describe('ExcludedAuthorsComponent', () => {
  const url = '/api/admin/happing-bars/store-a/excluded-authors';
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  function open(selected: string[] | null) {
    const fixture = TestBed.createComponent(ExcludedAuthorsComponent);
    fixture.componentRef.setInput('storeId', 'store-a');
    fixture.detectChanges();
    const load = http.expectOne({ method: 'GET', url });
    if (selected === null) {
      load.flush(null, { status: 500, statusText: 'Error' });
    } else {
      load.flush({ selected, candidates: ['公式', '店長'] });
    }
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
    const save = page.querySelector<HTMLButtonElement>('.save-authors')!;
    return { save, fixture, page, field, chips, type, enter };
  }

  it('blocks edits until a failed initial load is retried successfully', () => {
    const editor = open(null);
    expect(editor.field.disabled).toBe(true);
    expect(editor.save.disabled).toBe(true);
    editor.page.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    editor.fixture.detectChanges();
    expect(editor.page.querySelector('[role="alert"]')).toBeNull();
    http.expectOne({ method: 'GET', url }).flush({ selected: ['店長'], candidates: [] });
    editor.fixture.detectChanges();
    expect(editor.field.disabled).toBe(false);
    expect(editor.chips()[0]).toContain('店長');
  });

  it('commits additions and removals together only when Save is clicked', () => {
    const toasts = spyOnToasts();
    const editor = open(['店長', '公式']);
    expect(editor.save.disabled).toBe(true);
    editor.type(' スタッフ ');
    editor.enter(true);
    expect(editor.chips()).toHaveLength(2);
    editor.enter();
    expect(editor.field.value).toBe('');
    expect(editor.chips()).toHaveLength(3);
    editor.page.querySelector<HTMLButtonElement>('[aria-label="公式の除外を解除"]')!.click();
    editor.fixture.detectChanges();
    http.expectNone(url);
    editor.save.click();
    editor.fixture.detectChanges();
    expect(editor.save.disabled).toBe(true);
    expect(editor.page.querySelector('[role="progressbar"]')).not.toBeNull();
    const save = http.expectOne({ method: 'PATCH', url });
    expect(save.request.body).toEqual({ added: ['スタッフ'], removed: ['公式'] });
    expect(toasts()).toEqual([]);
    save.flush(null);
    expect(toasts()).toEqual([['保存に成功しました', 'success-toast']]);
    editor.fixture.detectChanges();
    expect(editor.page.querySelector('[role="progressbar"]')).not.toBeNull();
    http.expectOne({ method: 'GET', url }).flush({ selected: ['スタッフ', '店長'], candidates: [] });
    editor.fixture.detectChanges();
    expect(editor.chips()[0]).toContain('スタッフ');
    expect(editor.page.querySelector('[role="progressbar"]')).toBeNull();
    editor.fixture.detectChanges();
    expect(editor.save.disabled).toBe(true);
    expect(editor.page.textContent).not.toContain('保存しました');
    editor.fixture.destroy();

    const reopened = open(['スタッフ', '店長']);
    expect(reopened.chips()).toHaveLength(2);
    reopened.page.querySelector<HTMLButtonElement>('[aria-label="スタッフの除外を解除"]')!.click();
    reopened.fixture.detectChanges();
    expect(reopened.save.disabled).toBe(false);
    reopened.type('スタッフ');
    reopened.enter();
    expect(reopened.save.disabled).toBe(true);
  });

  it('saves an empty selection and ignores repeated clicks while saving', () => {
    const editor = open(['店長']);
    editor.page.querySelector<HTMLButtonElement>('[aria-label="店長の除外を解除"]')!.click();
    editor.fixture.detectChanges();
    editor.save.click();
    editor.save.click();
    const request = http.expectOne({ method: 'PATCH', url });
    expect(request.request.body).toEqual({ added: [], removed: ['店長'] });
    request.flush(null);
    http.expectOne({ method: 'GET', url }).flush({ selected: [], candidates: [] });
    editor.fixture.detectChanges();
    expect(editor.chips()).toHaveLength(0);
    expect(editor.save.disabled).toBe(true);
  });

  it('counts Unicode code points and waits for unconfirmed text before saving', () => {
    const editor = open([]);
    editor.type('🌱'.repeat(32));
    editor.enter();
    expect(editor.chips()).toHaveLength(1);
    editor.type('未確定');
    expect(editor.save.disabled).toBe(true);
    editor.type('');
    expect(editor.save.disabled).toBe(false);
  });

  it('filters the dropdown and saves a selected candidate', async () => {
    const editor = open(['店長']);
    editor.field.focus();
    editor.type('公');
    await editor.fixture.whenStable();
    const options = document.querySelectorAll('mat-option');
    expect(options).toHaveLength(1);
    (options[0] as HTMLElement).click();
    editor.fixture.detectChanges();
    http.expectNone(url);
    editor.save.click();
    const request = http.expectOne(url);
    expect(request.request.body).toEqual({ added: ['公式'], removed: [] });
    request.flush(null);
    http.expectOne({ method: 'GET', url }).flush(null, { status: 500, statusText: 'Error' });
    editor.fixture.detectChanges();
    expect(editor.page.querySelector('[role="progressbar"]')).toBeNull();
    expect(editor.page.textContent).toContain('取得できません');
    expect(editor.page.textContent).not.toContain('保存できません');
    expect(editor.save.disabled).toBe(true);
    expect(editor.field.disabled).toBe(true);
    editor.page.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    http.expectOne({ method: 'GET', url }).flush({ selected: ['店長', '公式'], candidates: [] });
    editor.fixture.detectChanges();
    expect(editor.chips()).toHaveLength(2);
  });

  it('rejects invalid and duplicate names and keeps the input after a failed save', () => {
    const toasts = spyOnToasts();
    const editor = open(['店長']);
    for (const name of ['　', 'あ'.repeat(33), '店長']) {
      editor.type(name);
      editor.enter();
      http.expectNone(url);
    }
    editor.type('新人');
    editor.enter();
    editor.save.click();
    http.expectOne(url).flush(null, { status: 500, statusText: 'Error' });
    editor.fixture.detectChanges();
    expect(editor.page.querySelector('[role="progressbar"]')).toBeNull();
    expect(editor.chips()[1]).toContain('新人');
    expect(editor.save.disabled).toBe(false);
    expect(editor.page.querySelector('[role="alert"]')?.textContent).toContain('保存できません');
    expect(toasts()).toEqual([['保存に失敗しました', 'error-toast']]);
  });
});
