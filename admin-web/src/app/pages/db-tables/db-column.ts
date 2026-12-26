import type { components } from '../../../../../api-types/schema';

export type DbColumnInfo = Readonly<components['schemas']['DbColumnInfo']>;

export type ColumnKind = 'text' | 'number' | 'date' | 'boolean' | 'id' | 'enum' | 'other';

/** 型の分類ごとのアイコン */
export const columnIcons: Readonly<Record<ColumnKind, string>> = {
  text: 'M5 7V5h14v2M12 5v14m-3 0h6',
  number: 'M9 4 7 20M17 4l-2 16M4 9h16M4 15h16',
  date: 'M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10.5h16M8 3.5V8m8-4.5V8',
  boolean: 'M8 7h8a5 5 0 0 1 0 10H8A5 5 0 0 1 8 7zM18 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  id: 'M12 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM11 11l8.5 8.5M16 16l2.5-2.5',
  enum: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  other: 'M12 3.5 20 8v8l-8 4.5L4 16V8zM4 8l8 4.5L20 8M12 12.5v8',
};

export function columnKind({ type, enumValues }: DbColumnInfo): ColumnKind {
  if (enumValues.length) return 'enum';
  if (type === 'uuid') return 'id';
  if (type === 'boolean') return 'boolean';
  if (/^(character|text)/.test(type)) return 'text';
  if (/^(date|time)/.test(type)) return 'date';
  if (/^(numeric|integer|smallint|bigint|real|double)/.test(type)) return 'number';
  return 'other';
}

/** 一覧の上に表示する、項目の内訳 */
export function columnOverview(columns: readonly DbColumnInfo[]) {
  const nullable = columns.filter(column => column.nullable).length;
  return [
    { label: '項目数', count: columns.length },
    { label: '必須', count: columns.length - nullable },
    { label: 'NULL可', count: nullable },
    { label: 'Enum', count: columns.filter(column => column.enumValues.length).length },
  ];
}
