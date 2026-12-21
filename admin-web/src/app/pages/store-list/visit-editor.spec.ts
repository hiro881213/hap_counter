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
