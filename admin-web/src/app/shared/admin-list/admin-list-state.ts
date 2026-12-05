import { type HttpErrorResponse } from '@angular/common/http';
import { computed, signal, type Signal } from '@angular/core';
import type { Observable } from 'rxjs';

export interface AdminListViewState {
  readonly records: Signal<readonly unknown[] | null>;
  readonly loadFailed: Signal<boolean>;
  readonly updateError: Signal<string | null>;
  readonly busy: Signal<boolean>;
  reload(): void;
}

export function createAdminListState<T>(load: () => Observable<readonly T[]>) {
  const records = signal<readonly T[] | null>(null);
  const loadFailed = signal(false);
  const updateError = signal<string | null>(null);
  const updating = signal(false);
  const busy = computed(() => updating() || (records() === null && !loadFailed()));

  function reload(): void {
    records.set(null);
    loadFailed.set(false);
    load().subscribe({
      next: (items) => records.set(items),
      error: () => loadFailed.set(true),
    });
  }

  function update(request: Observable<unknown>, errorMessage: (status: number) => string): void {
    if (busy()) return;

    updating.set(true);
    updateError.set(null);
    request.subscribe({
      next: () => {
        reload();
        updating.set(false);
      },
      error: (error: HttpErrorResponse) => {
        updateError.set(errorMessage(error.status));
        updating.set(false);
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
