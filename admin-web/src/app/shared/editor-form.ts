import { toSignal } from '@angular/core/rxjs-interop';
import type { AbstractControl, FormGroup, ValidatorFn } from '@angular/forms';
import { map } from 'rxjs';

export function formValues<T extends { [K in keyof T]: AbstractControl }>(form: FormGroup<T>) {
  return toSignal(form.valueChanges.pipe(map(() => form.getRawValue())), { initialValue: form.getRawValue() });
}

export function nameValidator(kind: 'store' | 'location'): ValidatorFn {
  return control => {
    const value: string = control.value;
    const trimmed = value.trim();
    if (!trimmed) return { required: true };
    if (value.includes('\0')) return { invalidCharacter: true };
    return Array.from(kind === 'store' ? trimmed : value).length > 64 ? { tooLong: true } : null;
  };
}
