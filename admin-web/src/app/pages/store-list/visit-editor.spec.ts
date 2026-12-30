import { describe, expect, it } from 'vitest';
import { VisitEditor } from './visit-editor';

describe('VisitEditor', () => {
  it('is filled only when both a visit date and any count are entered', () => {
    const editor = new VisitEditor();
    expect(editor.filled()).toBe(false);

    editor.change('unknownGenderCount', 1);
    expect(editor.filled()).toBe(false);

    editor.select(new Date('2026-12-20T00:00:00'));
    expect(editor.filled()).toBe(true);
    expect(editor.value()).toEqual({ visitDate: '2026-12-20', maleCount: 0, femaleCount: 0, unknownGenderCount: 1 });

    editor.change('unknownGenderCount', -1);
    expect(editor.filled()).toBe(false);
  });

  it('starts with the default visit date when there are no visits and returns to it on reset', () => {
    const defaultDate = new Date('2026-12-21T00:00:00');
    const editor = new VisitEditor([], { defaultDate });
    expect(editor.date()).toEqual(defaultDate);
    expect(editor.filled()).toBe(false);

    editor.select(new Date('2026-12-20T00:00:00'));
    editor.change('maleCount', 1);
    editor.reset();
    expect(editor.date()).toEqual(defaultDate);
    expect(editor.filled()).toBe(false);

    // 登録済みの来店情報があれば、その来店年月日を優先する。
    const visit = { visitDate: '2026-12-19', maleCount: 1, femaleCount: 0, unknownGenderCount: 0 };
    expect(new VisitEditor([visit], { defaultDate }).value()).toEqual(visit);
  });

  it('returns to the saved visit on reset, including after another save', () => {
    const visit = { visitDate: '2026-12-20', maleCount: 2, femaleCount: 1, unknownGenderCount: 0 };
    const editor = new VisitEditor([visit]);
    editor.change('maleCount', 1);
    editor.state.set('failed');

    editor.reset();
    expect(editor.value()).toEqual(visit);
    expect(editor.state()).toBe('idle');

    editor.select(new Date('2026-12-21T00:00:00'));
    const moved = { ...visit, visitDate: '2026-12-21' };
    editor.markSaved(moved);
    editor.change('femaleCount', 1);
    editor.reset();
    expect(editor.value()).toEqual(moved);
  });

  it('is edited only while the input differs from the saved visit or the initial state', () => {
    const visit = { visitDate: '2026-12-20', maleCount: 2, femaleCount: 1, unknownGenderCount: 0 };
    const saved = new VisitEditor([visit]);
    expect(saved.edited()).toBe(false);
    saved.change('maleCount', 1);
    expect(saved.edited()).toBe(true);
    saved.change('maleCount', -1);
    expect(saved.edited()).toBe(false);
    saved.select(new Date('2026-12-21T00:00:00'));
    expect(saved.edited()).toBe(true);
    saved.markSaved(saved.value()!);
    expect(saved.edited()).toBe(false);

    const empty = new VisitEditor([], { defaultDate: new Date('2026-12-21T00:00:00') });
    expect(empty.edited()).toBe(false);
    empty.select(new Date('2026-12-20T00:00:00'));
    expect(empty.edited()).toBe(true);
    empty.reset();
    expect(empty.edited()).toBe(false);

    const undated = new VisitEditor();
    undated.change('femaleCount', 1);
    expect(undated.edited()).toBe(true);
    expect(undated.value()).toBeNull();
  });
});
