import { MAT_DATE_LOCALE, provideNativeDateAdapter } from '@angular/material/core';

/** Datepicker の日付を日本語の yyyy/MM/dd で表示する。 */
export function provideJapaneseDateAdapter() {
  return [provideNativeDateAdapter(), { provide: MAT_DATE_LOCALE, useValue: 'ja-JP' }];
}
