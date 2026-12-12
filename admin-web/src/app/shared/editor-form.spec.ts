import { FormControl } from '@angular/forms';
import { expect, it } from 'vitest';
import { nameValidator } from './editor-form';

it('店舗名だけ前後の空白を除いて64文字を数える', () => {
  const name = new FormControl(' ' + '𠮷'.repeat(64) + ' ', { nonNullable: true });
  expect(nameValidator('store')(name)).toBeNull();
  expect(nameValidator('location')(name)).toEqual({ tooLong: true });
  name.setValue('店舗\0名');
  expect(nameValidator('store')(name)).toEqual({ invalidCharacter: true });
});
