import { describe, expect, it } from 'vitest';
import { columnKind, columnOverview, type DbColumnInfo } from './db-column';

function column(type: string, fields: Partial<DbColumnInfo> = {}): DbColumnInfo {
  return { name: 'column', type, enumValues: [], nullable: false, ...fields };
}

describe('columnKind', () => {
  it.each([
    ['character varying', 'text'],
    ['text', 'text'],
    ['numeric', 'number'],
    ['integer', 'number'],
    ['date', 'date'],
    ['date[]', 'date'],
    ['timestamp with time zone', 'date'],
    ['boolean', 'boolean'],
    ['uuid', 'id'],
    ['jsonb', 'other'],
  ])('%s を %s に分類する', (type, kind) => {
    expect(columnKind(column(type))).toBe(kind);
  });

  it('値の定義がある型は、型名にかかわらず Enum に分類する', () => {
    expect(columnKind(column('text_status', { enumValues: ['ERROR'] }))).toBe('enum');
  });
});

describe('columnOverview', () => {
  it('項目がないときは、すべて0件にする', () => {
    expect(columnOverview([]).map(item => item.count)).toEqual([0, 0, 0, 0]);
  });
});
