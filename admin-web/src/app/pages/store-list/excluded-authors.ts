import { HttpClient } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatAutocompleteModule, MatAutocompleteTrigger } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { happingBarsUrl } from './store-record';

interface AuthorOptions {
  selected: string[];
  candidates: string[];
}

@Component({
  selector: 'app-excluded-authors',
  imports: [MatAutocompleteModule, MatButtonModule, MatChipsModule, MatFormFieldModule, MatProgressBarModule],
  template: `
    <mat-form-field appearance="outline" subscriptSizing="dynamic">
      <mat-label>除外投稿者名</mat-label>
      <mat-chip-grid #grid aria-label="除外投稿者名" [disabled]="!loaded() || saving()">
        @for (name of selected(); track name) {
          <mat-chip-row (removed)="change(name, false, field)">
            {{ name }}
            <button type="button" matChipRemove [attr.aria-label]="name + 'の除外を解除'">×</button>
          </mat-chip-row>
        }
      </mat-chip-grid>
      <input #field #trigger="matAutocompleteTrigger" [matChipInputFor]="grid"
        [matChipInputSeparatorKeyCodes]="[]" [matAutocomplete]="options"
        placeholder="投稿者名を入力"
        (input)="query.set(field.value); saved.set(false); error.set('')" (keydown)="enter($event, trigger, field)" />
      <mat-autocomplete #options="matAutocomplete" (optionSelected)="change($event.option.value.trim(), true, field)">
        @for (name of matches(); track name) {
          <mat-option [value]="name">{{ name }}</mat-option>
        }
      </mat-autocomplete>
      <mat-hint aria-live="polite">
        {{ saved() && !saving() ? '保存しました。' : '候補を選択、または32文字以内で入力してEnterで追加' }}
      </mat-hint>
    </mat-form-field>
    <button mat-flat-button type="button" class="save-authors" [disabled]="!canSave()" (click)="save()">
      {{ saving() ? '保存中…' : '保存' }}
    </button>
    @if (saving()) {
      <mat-progress-bar mode="indeterminate" aria-label="除外投稿者名を保存中" />
    }
    @if (error()) {
      <p role="alert">{{ error() }}
        @if (!loaded()) { <button type="button" (click)="load()">再読み込み</button> }
      </p>
    }
  `,
  styles: `
    @use '@angular/material' as mat;

    mat-chip-row {
      @include mat.chips-overrides((
        elevated-container-color: #eff9dc,
        outline-color: #d1d5db,
        label-text-color: var(--admin-text-color),
        with-trailing-icon-trailing-icon-color: var(--admin-text-color),
      ));
    }

    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: start;
      column-gap: 0.75rem;
      margin-block-start: 1.5rem;
    }
    .save-authors {
      margin-block-start: 0.5rem;
      border-radius: 0.5rem;
      min-width: 5rem;
      padding-inline: 0.875rem;
    }
    .save-authors:not(:disabled) { background: #0369a1; color: white; }
    mat-progress-bar { grid-column: 1 / -1; margin-block-start: 0.5rem; }
    mat-form-field { width: 100%; }
    mat-hint { color: #475569; }
    [role="alert"] { grid-column: 1 / -1; color: #b91c1c; font-size: var(--font-size-control); }
    button[matChipRemove] { font-size: 1.125rem; }
  `,
})
export class ExcludedAuthorsComponent {
  readonly saveCompleted = output<void>();
  readonly storeId = input.required<string>();
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly url = computed(() => `${happingBarsUrl}/${this.storeId()}/excluded-authors`);
  private readonly candidates = signal<string[]>([]);
  protected readonly selected = signal<string[]>([]);
  protected readonly query = signal('');
  protected readonly loaded = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  private readonly original = signal<string[]>([]);
  protected readonly saved = signal(false);
  private readonly changes = computed(() => {
    const before = new Set(this.original());
    const after = new Set(this.selected());
    return {
      added: this.selected().filter(name => !before.has(name)),
      removed: this.original().filter(name => !after.has(name)),
    };
  });
  protected readonly canSave = computed(() => {
    const { added, removed } = this.changes();
    return this.loaded() && !this.saving() && !this.query().trim() && (added.length > 0 || removed.length > 0);
  });
  protected readonly matches = computed(() => {
    const query = this.query().trim().toLowerCase();
    const selected = new Set(this.selected());
    return this.candidates().filter(name => !selected.has(name) && name.toLowerCase().includes(query));
  });

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.error.set('');
    this.http.get<AuthorOptions>(this.url()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ selected, candidates }) => {
        this.original.set(selected);
        this.selected.set(selected);
        this.candidates.set(candidates);
        this.loaded.set(true);
        this.saving.set(false);
      },
      error: () => {
        this.saving.set(false);
        this.loaded.set(false);
        this.error.set('除外投稿者名を取得できませんでした。');
      },
    });
  }

  protected enter(event: KeyboardEvent, trigger: MatAutocompleteTrigger, field: HTMLInputElement): void {
    if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229 || event.defaultPrevented || trigger.activeOption) return;
    event.preventDefault();
    trigger.closePanel();
    this.change(field.value.trim(), true, field);
  }

  protected change(name: string, excluded: boolean, field: HTMLInputElement): void {
    if (!this.loaded() || this.saving()) return;
    if (!name || [...name].length > 32) {
      this.error.set('投稿者名は1〜32文字で入力してください。');
      return;
    }
    if (excluded && this.selected().includes(name)) {
      this.error.set('すでに選択されています。');
      return;
    }
    this.error.set('');
    this.saved.set(false);
    this.selected.update(names => excluded ? [...names, name] : names.filter(value => value !== name));
    if (excluded) {
      field.value = '';
      this.query.set('');
    } else if (!this.candidates().includes(name)) {
      this.candidates.update(names => [...names, name]);
    }
  }

  protected save(): void {
    if (!this.canSave()) return;
    this.error.set('');
    this.saving.set(true);
    this.http.patch<void>(this.url(), this.changes()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saved.set(true);
        this.load();
        this.saveCompleted.emit();
      },
      error: () => {
        this.saving.set(false);
        this.error.set('除外投稿者名を保存できませんでした。もう一度お試しください。');
      },
    });
  }
}
