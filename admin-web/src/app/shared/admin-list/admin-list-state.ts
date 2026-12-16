import { type HttpErrorResponse } from '@angular/common/http';
import { computed, inject, signal, type Signal } from '@angular/core';
import type { Observable } from 'rxjs';
import { Toast, type ToastAction } from '../toast';

export interface AdminListViewState {
  readonly records: Signal<readonly unknown[] | null>;
  readonly loadFailed: Signal<boolean>;
  readonly updateError: Signal<string | null>;
  readonly busy: Signal<boolean>;
  reload(): void;
}

export function createAdminListState<T>(load: () => Observable<readonly T[]>) {
  const toast = inject(Toast);
  const records = signal<readonly T[] | null>(null);
  const loadFailed = signal(false);
  const updateError = signal<string | null>(null);
  const updating = signal(false);
  const busy = computed(() => updating() || (records() === null && !loadFailed()));

  function reload(): void {
    records.set(null);
    loadFailed.set(false);
    load().subscribe({
      next: items => records.set(items),
      error: () => loadFailed.set(true),
    });
  }

  function update(request: Observable<unknown>, action: ToastAction, errorMessage: (status: number) => string): void {
    if (busy()) return;

    updating.set(true);
    updateError.set(null);
    request.subscribe({
      next: () => {
        reload();
        updating.set(false);
        toast.success(action);
      },
      error: (error: HttpErrorResponse) => {
        updateError.set(errorMessage(error.status));
        updating.set(false);
        toast.failure(action);
      },
    });
  }

  return {
    records: records.asReadonly(),
    loadFailed: loadFailed.asReadonly(),
    updateError: updateError.asReadonly(),
    busy,
    reload,
    update,
  };
}
