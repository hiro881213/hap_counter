import { Component, signal } from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { mdiAccountQuestion, mdiFaceMan, mdiFaceWoman } from '@mdi/js';

@Component({
  selector: 'app-visit-counts',
  imports: [MatTooltipModule],
  styleUrl: './visit-counts.scss',
  template: `
    @for (group of groups; track group.label) {
      <div role="group" [attr.aria-label]="group.label">
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          [style.color]="group.color"
          [matTooltip]="group.label"
          aria-hidden="true"
        >
          <path [attr.d]="group.path" />
        </svg>
        <button
          type="button"
          [attr.aria-label]="group.label + 'を1人減らす'"
          [disabled]="group.count() === 0"
          (click)="group.count.set(group.count() - 1)"
        >
          −
        </button>
        <output [attr.aria-label]="group.label + 'の人数'">{{ group.count() }}</output>
        <button
          type="button"
          [attr.aria-label]="group.label + 'を1人増やす'"
          (click)="group.count.set(group.count() + 1)"
        >
          +
        </button>
      </div>
    }
  `,
})
export class VisitCountsComponent {
  protected readonly groups = [
    { label: '男性', path: mdiFaceMan, color: '#32689f', count: signal(0) },
    { label: '女性', path: mdiFaceWoman, color: '#aa406b', count: signal(0) },
    { label: '不明', path: mdiAccountQuestion, color: '#626e7a', count: signal(0) },
  ];
}
