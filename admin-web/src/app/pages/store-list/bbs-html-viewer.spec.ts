import { TestBed } from '@angular/core/testing';
import { EditorView } from '@codemirror/view';
import { expect, it } from 'vitest';
import { BbsHtmlViewerComponent } from './bbs-html-viewer';

async function mount(source: string) {
  const fixture = TestBed.createComponent(BbsHtmlViewerComponent);
  fixture.componentRef.setInput('source', source);
  fixture.detectChanges();
  await fixture.whenStable();
  const page: HTMLElement = fixture.nativeElement;
  const editor = () => EditorView.findFromDOM(page.querySelector('.cm-content')!)!;
  return { page, editor, fixture };
}

it('タグの階層をインデントし、原文との切り替え後も読み取り専用で表示する', async () => {
  const original = '<section><div><p>投稿</p><p>返信</p></div></section>';
  const { page, editor, fixture } = await mount(original);
  expect(editor().state.doc.toString()).toContain('<section>\n  <div>\n    <p>投稿</p>');
  expect(page.querySelector('.cm-foldGutter')).not.toBeNull();
  expect(page.querySelector('.cm-lineNumbers')).not.toBeNull();
  expect(editor().state.readOnly).toBe(true);
  const content = page.querySelector('.cm-content')!;
  expect(content.getAttribute('aria-label')).toBe('BBSのHTML');
  expect(content.getAttribute('aria-readonly')).toBe('true');
  const initialView = editor();
  const toggle = page.querySelector('button')!;
  toggle.click();
  fixture.detectChanges();
  expect(editor().state.doc.toString()).toBe(original);
  expect(editor().state.readOnly).toBe(true);
  toggle.click();
  fixture.detectChanges();
  expect(editor()).toBe(initialView);
  expect(editor().state.doc.lines).toBeGreaterThan(1);
  expect(page.querySelectorAll('.cm-editor')).toHaveLength(1);
});

it('閉じタグが余っても整形し、スクリプトをDOMに挿入しない', async () => {
  const source = '<div><p>投稿</p></div><script>alert(1)</script></div>';
  const { page, editor, fixture } = await mount(source);
  expect(editor().state.doc.toString()).toBe(
    '<div>\n  <p>\n    投稿\n  </p>\n</div>\n<script>alert(1)</script>\n</div>',
  );
  page.querySelector('button')!.click();
  fixture.detectChanges();
  expect(editor().state.doc.toString()).toBe(source);
  expect(page.querySelector('script')).toBeNull();
});

it('大きなHTMLも簡易整形し、別のHTMLに変わったら整形を再開する', async () => {
  const content = 'a'.repeat(256 * 1024);
  const source = `<p>${content}</p>`;
  const { page, editor, fixture } = await mount(source);
  expect(editor().state.doc.toString()).toBe(`<p>\n  ${content}\n</p>`);
  fixture.componentRef.setInput('source', '<div><p>投稿</p><p>返信</p></div>');
  fixture.detectChanges();
  await fixture.whenStable();
  expect(page.querySelector('button')?.textContent).toContain('原文を表示');
  expect(editor().state.doc.toString()).toContain('  <p>返信</p>');
});

it('簡易整形で閉じタグが省略された段落と整形済みテキストを区別する', async () => {
  const source = '</span><pre>  a\n  b</pre><div><p>投稿<p>返信';
  const { editor } = await mount(source);
  expect(editor().state.doc.toString()).toBe('</span>\n<pre>  a\n  b</pre>\n<div>\n  <p>\n    投稿\n  <p>\n    返信');
});

it('整形上限を超えたときは理由と原文を表示する', async () => {
  const source = 'a'.repeat(2 * 1024 * 1024 + 1);
  const { page, editor } = await mount(source);
  expect(page.querySelector('[role="status"]')?.textContent).toContain('HTMLが大きい');
  expect(page.querySelector('button')).toBeNull();
  expect(editor().state.doc.toString()).toBe(source);
});

const postPage = { posts: [{ message: '<b>投稿</b>  本文' }], page: 1 };
it.each([
  ['1ページ', postPage],
  ['複数ページ', [postPage, { ...postPage, page: 2 }]],
])('投稿一覧のJSON（%s）を整形し、原文に切り替えられる', async (_, data) => {
  const original = JSON.stringify(data);
  const { page, editor, fixture } = await mount(original);
  expect(editor().state.doc.toString()).toBe(JSON.stringify(data, null, 2));
  page.querySelector('button')!.click();
  fixture.detectChanges();
  expect(editor().state.doc.toString()).toBe(original);
});

it('HTMLがない間だけ表示欄を小さくする', async () => {
  const { page, fixture } = await mount('');
  expect(page.classList.contains('empty')).toBe(true);
  fixture.componentRef.setInput('source', '<p>投稿</p>');
  fixture.detectChanges();
  expect(page.classList.contains('empty')).toBe(false);
});
