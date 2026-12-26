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
    const editor = new VisitEditor([], undefined, defaultDate);
    expect(editor.date()).toEqual(defaultDate);
    expect(editor.filled()).toBe(false);

    editor.select(new Date('2026-12-20T00:00:00'));
    editor.change('maleCount', 1);
    editor.reset();
    expect(editor.date()).toEqual(defaultDate);
    expect(editor.filled()).toBe(false);

    // 登録済みの来店情報があれば、その来店年月日を優先する。
    const visit = { visitDate: '2026-12-19', maleCount: 1, femaleCount: 0, unknownGenderCount: 0 };
    expect(new VisitEditor([visit], undefined, defaultDate).value()).toEqual(visit);
  });

  it('resets the visit date, counts and failed state', () => {
    const editor = new VisitEditor([{ visitDate: '2026-12-20', maleCount: 2, femaleCount: 1, unknownGenderCount: 0 }]);
    editor.state.set('failed');
    expect(editor.filled()).toBe(true);

    editor.reset();
    expect(editor.date()).toBeNull();
    expect(editor.counts()).toEqual({ maleCount: 0, femaleCount: 0, unknownGenderCount: 0 });
    expect(editor.state()).toBe('idle');
    expect(editor.filled()).toBe(false);
  });
});
