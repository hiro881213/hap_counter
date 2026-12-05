import { NgTemplateOutlet } from '@angular/common';
import { Component, input, output, type OnInit, type TemplateRef } from '@angular/core';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import type { AdminListViewState } from './admin-list-state';

@Component({
  selector: 'app-admin-list',
  imports: [MatProgressBarModule, NgTemplateOutlet],
  templateUrl: './admin-list.html',
  styleUrl: './admin-list.scss',
})
export class AdminListComponent implements OnInit {
  readonly title = input.required<string>();
  readonly addLabel = input.required<string>();
  readonly refreshLabel = input.required<string>();
  readonly emptyMessage = input.required<string>();
  readonly regionLabel = input<string>();
  readonly state = input.required<AdminListViewState>();
  readonly table = input.required<TemplateRef<unknown>>();
  readonly add = output<void>();

  ngOnInit(): void {
    this.state().reload();
  }
}
