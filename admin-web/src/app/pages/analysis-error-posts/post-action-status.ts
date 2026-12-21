import { Component, input } from '@angular/core';

export type PostAction = 'NONE' | 'DELETE';

export const postActionLabels: Readonly<Record<PostAction, string>> = {
  NONE: '未設定',
  DELETE: '削除設定',
};

/** 解析エラー投稿に設定した操作を、店舗名の横に丸いアイコンで示す。 */
@Component({
  selector: 'app-post-action-status',
  host: { class: 'post-action-status', '[attr.data-action]': 'action()' },
  styleUrl: './post-action-status.scss',
  template: `
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      @switch (action()) {
        @case ('DELETE') {
          <path d="M4 7h16M10 11v6m4-6v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
        }
        @case ('NONE') {
          <path d="M7 12h10" />
        }
      }
    </svg>
  `,
})
export class PostActionStatusComponent {
  readonly action = input.required<PostAction>();
}
