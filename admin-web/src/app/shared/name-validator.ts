import type { ValidatorFn } from '@angular/forms';

export function nameValidator(trimBeforeCounting: boolean): ValidatorFn {
  return control => {
    const value: string = control.value;
    if (!value.trim()) return { required: true };
    return Array.from(trimBeforeCounting ? value.trim() : value).length > 64 ? { tooLong: true } : null;
  };
}
