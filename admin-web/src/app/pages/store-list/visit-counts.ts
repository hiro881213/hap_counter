import { Component, signal, type WritableSignal } from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { postAvatars } from './post-avatars';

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
          (click)="changeCount(group.count, -1)"
        >
          −
        </button>
        <output [attr.aria-label]="group.label + 'の人数'">{{ group.count() }}</output>
        <button type="button" [attr.aria-label]="group.label + 'を1人増やす'" (click)="changeCount(group.count, 1)">
          +
        </button>
      </div>
    }
  `,
})
export class VisitCountsComponent {
  protected readonly groups = [
    { ...postAvatars.MAN, count: signal(0) },
    { ...postAvatars.WOMAN, count: signal(0) },
    { ...postAvatars.OTHER, label: '不明', count: signal(0) },
  ];

  protected changeCount(count: WritableSignal<number>, delta: -1 | 1): void {
    count.update(value => Math.max(0, value + delta));
  }
}
