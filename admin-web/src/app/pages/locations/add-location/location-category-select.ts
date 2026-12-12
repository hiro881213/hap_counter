import { Component, computed, input, model, output } from '@angular/core';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import type { LocationInfo } from '../../../shared/location-catalog';

@Component({
  selector: 'app-location-category-select',
  imports: [MatAutocompleteModule, MatFormFieldModule, MatInputModule],
  styles: ['mat-form-field { inline-size: 100%; }'],
  template: `
    <mat-form-field appearance="outline" subscriptSizing="dynamic">
      <mat-label>{{ label() }}</mat-label>
      <input
        matInput
        #field
        type="text"
        autocomplete="off"
        [value]="selected()?.name ?? query()"
        [disabled]="options().length === 0"
        [matAutocomplete]="suggestions"
        (input)="search(field.value)"
      />
      <mat-autocomplete
        #suggestions="matAutocomplete"
        [displayWith]="displayName"
        (optionSelected)="select($event.option.value)"
      >
        @for (option of filteredOptions(); track option.identifierId) {
          <mat-option [value]="option">{{ option.name }}</mat-option>
        }
      </mat-autocomplete>
      @if (statusHint(); as hint) {
        <mat-hint>{{ hint }}</mat-hint>
      } @else if (filteredOptions().length === 0) {
        <mat-hint>{{ noMatchHint() }}</mat-hint>
      }
    </mat-form-field>
  `,
})
export class LocationCategorySelectComponent {
  readonly label = input.required<string>();
  readonly options = input.required<readonly LocationInfo[]>();
  readonly statusHint = input<string>();
  readonly noMatchHint = input.required<string>();
  readonly query = model('');
  readonly selected = input<LocationInfo | null>(null);
  readonly selectedChange = output<LocationInfo | null>();
  protected readonly filteredOptions = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.options().filter(option => option.name.toLowerCase().includes(query));
  });
  protected readonly displayName = (option: LocationInfo | null): string => option?.name ?? '';

  protected search(value: string): void {
    this.query.set(value);
    this.selectedChange.emit(null);
  }

  protected select(option: LocationInfo): void {
    this.query.set('');
    this.selectedChange.emit(option);
  }
}
