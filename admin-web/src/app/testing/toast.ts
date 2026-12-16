import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { vi } from 'vitest';

export function spyOnToasts() {
  const open = vi.spyOn(TestBed.inject(MatSnackBar), 'open');
  return () => open.mock.calls.map(([message, , config]) => [message, config?.panelClass]);
}
