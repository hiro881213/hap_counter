import { NgTemplateOutlet } from '@angular/common';
import { Component, input, output, type OnInit, type TemplateRef } from '@angular/core';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import type { AdminListViewState } from './admin-list-state';

@Component({
  selector: 'app-admin-list',
  imports: [MatProgressBarModule, MatTooltipModule, NgTemplateOutlet],
  templateUrl: './admin-list.html',
  styleUrl: './admin-list.scss',
  host: { '[class.scroll-body]': 'scrollBody()', '[class.cards]': 'cards()' },
})
export class AdminListComponent implements OnInit {
  readonly title = input.required<string>();
  /** 指定しない画面では追加ボタンを表示しない。 */
  readonly addLabel = input<string>();
  readonly addDisabled = input(false);
  readonly addDisabledHint = input('');
  /** 指定しない画面では更新ボタンを表示しない。 */
  readonly refreshLabel = input<string>();
  readonly emptyMessage = input.required<string>();
  readonly showCount = input(false);
  readonly regionLabel = input<string>();
  /** 親の高さに収め、見出しを固定して一覧だけをスクロールさせる。 */
  readonly scrollBody = input(false);
  /** 表ではなく1件ずつのカードを並べる画面では、一覧の枠を消してカードを背景の上に並べる。 */
  readonly cards = input(false);
  readonly state = input.required<AdminListViewState>();
  readonly table = input.required<TemplateRef<unknown>>();
  readonly add = output<void>();

  ngOnInit(): void {
    this.state().reload();
  }
}
