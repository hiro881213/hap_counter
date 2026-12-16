import type { components } from '../../../../../api-types/schema';
import { HttpClient } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatAutocompleteModule, MatAutocompleteTrigger } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { EMPTY, catchError, switchMap, tap } from 'rxjs';
import { Toast } from '../../shared/toast';
import { happingBarsUrl } from './store-record';

type AuthorOptions = components['schemas']['BbsAuthorOptions'];

@Component({
  selector: 'app-excluded-authors',
  imports: [MatAutocompleteModule, MatButtonModule, MatChipsModule, MatFormFieldModule, MatProgressBarModule],
  templateUrl: './excluded-authors.html',
  styleUrl: './excluded-authors.scss',
})
export class ExcludedAuthorsComponent {
  readonly saveCompleted = output<void>();
  readonly storeId = input.required<string>();
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toast = inject(Toast);
  private readonly url = computed(() => `${happingBarsUrl}/${this.storeId()}/excluded-authors`);
  private readonly candidates = signal<string[]>([]);
  private readonly original = signal<string[]>([]);
  private readonly query = signal('');
  protected readonly selected = signal<string[]>([]);
  protected readonly error = signal('');
  protected readonly state = signal<'loading' | 'ready' | 'saving' | 'refreshing' | 'loadFailed'>('loading');
  protected readonly editable = computed(() => this.state() === 'ready');
  protected readonly saving = computed(() => this.state() === 'saving' || this.state() === 'refreshing');

  private readonly selectedNames = computed(() => new Set(this.selected()));
  private readonly changes = computed(() => {
    const before = new Set(this.original());
    const after = this.selectedNames();
    return {
      added: this.selected().filter(name => !before.has(name)),
      removed: this.original().filter(name => !after.has(name)),
    };
  });
  protected readonly canSave = computed(() => {
    const { added, removed } = this.changes();
    return this.editable() && !this.query().trim() && (added.length > 0 || removed.length > 0);
  });
  protected readonly matches = computed(() => {
    const query = this.query().trim().toLowerCase();
    const selected = this.selectedNames();
    return this.candidates().filter(name => !selected.has(name) && name.toLowerCase().includes(query));
  });

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.state.set('loading');
    this.error.set('');
    this.fetchOptions().pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
  }

  private fetchOptions() {
    return this.http.get<AuthorOptions>(this.url()).pipe(
      tap(({ selected, candidates }) => {
        this.original.set(selected);
        this.selected.set(selected);
        this.candidates.set(candidates);
        this.state.set('ready');
      }),
      catchError(() => {
        this.state.set('loadFailed');
        this.error.set('除外投稿者名を取得できませんでした。');
        return EMPTY;
      }),
    );
  }

  protected onInput(value: string): void {
    this.query.set(value);
    this.state.set('ready');
    this.error.set('');
  }

  protected enter(event: KeyboardEvent, trigger: MatAutocompleteTrigger, field: HTMLInputElement): void {
    if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
    if (event.defaultPrevented || (trigger.panelOpen && trigger.activeOption)) return;
    event.preventDefault();
    trigger.closePanel();
    this.add(field.value, field);
  }

  protected add(value: string, field: HTMLInputElement): void {
    if (!this.editable()) return;
    const name = value.trim();
    if (!name || [...name].length > 32) {
      this.error.set('投稿者名は1〜32文字で入力してください。');
      return;
    }
    if (this.selectedNames().has(name)) {
      this.error.set('すでに選択されています。');
      return;
    }
    this.selected.update(names => [...names, name]);
    field.value = '';
    this.onInput('');
  }

  protected remove(name: string): void {
    if (!this.editable()) return;
    this.state.set('ready');
    this.error.set('');
    this.selected.update(names => names.filter(value => value !== name));
    if (!this.candidates().includes(name)) {
      this.candidates.update(names => [...names, name]);
    }
  }

  protected save(): void {
    if (!this.canSave()) return;
    this.error.set('');
    this.state.set('saving');
    this.http
      .patch<void>(this.url(), this.changes())
      .pipe(
        switchMap(() => {
          this.state.set('refreshing');
          this.toast.success('保存');
          this.saveCompleted.emit();
          return this.fetchOptions();
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        error: () => {
          this.state.set('ready');
          this.error.set('除外投稿者名を保存できませんでした。もう一度お試しください。');
          this.toast.failure('保存');
        },
      });
  }
}
