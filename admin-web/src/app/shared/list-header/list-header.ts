import { Component, input, output } from '@angular/core';

@Component({
  selector: 'app-list-header',
  templateUrl: './list-header.html',
  styleUrl: './list-header.scss',
})
export class ListHeaderComponent {
  readonly title = input.required<string>();
  readonly addLabel = input.required<string>();
  readonly refreshLabel = input.required<string>();
  readonly addDisabled = input(false);
  readonly refreshDisabled = input(false);
  readonly add = output<void>();
  readonly refresh = output<void>();
}
