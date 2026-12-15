import { Component, input } from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import type { VisitEditor } from './visit-editor';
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
          [disabled]="editor().state() === 'saving' || editor().counts()[group.key] === 0"
          (click)="editor().change(group.key, -1)"
        >
          −
        </button>
        <output [attr.aria-label]="group.label + 'の人数'">{{ editor().counts()[group.key] }}</output>
        <button
          type="button"
          [attr.aria-label]="group.label + 'を1人増やす'"
          [disabled]="editor().state() === 'saving'"
          (click)="editor().change(group.key, 1)"
        >
          +
        </button>
      </div>
    }
  `,
})
export class VisitCountsComponent {
  readonly editor = input.required<VisitEditor>();
  protected readonly groups = [
    { ...postAvatars.MAN, key: 'maleCount' },
    { ...postAvatars.WOMAN, key: 'femaleCount' },
    { ...postAvatars.OTHER, label: '不明', key: 'unknownGenderCount' },
  ] as const;
}
