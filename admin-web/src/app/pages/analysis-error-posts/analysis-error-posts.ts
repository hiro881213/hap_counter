import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { forkJoin, map, tap } from 'rxjs';
import { AdminListComponent } from '../../shared/admin-list/admin-list';
import { ListDeleteButtonComponent } from '../../shared/admin-list/list-delete-button';
import { ListUndoButtonComponent } from '../../shared/admin-list/list-undo-button';
import { createAdminListState, type AdminListViewState } from '../../shared/admin-list/admin-list-state';
import { provideJapaneseDateAdapter } from '../../shared/date-adapter';
import { currentPostDate } from '../../shared/post-date';
import { RegionToggleComponent } from '../../shared/region-toggle/region-toggle';
import { PostAvatarComponent } from '../store-list/post-avatar';
import { loadStoreLocations, type StoreLocations } from '../store-list/store-locations';
import { isInRegion, loadStoreRegion } from '../store-list/store-region';
import { loadAnalysisErrorPosts } from './analysis-error-post';
import { PostActionStatusComponent, postActionLabels } from './post-action-status';

@Component({
  selector: 'app-analysis-error-posts',
  imports: [
    AdminListComponent,
    DatePipe,
    ListDeleteButtonComponent,
    ListUndoButtonComponent,
    MatButtonModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatInputModule,
    MatTooltipModule,
    PostActionStatusComponent,
    PostAvatarComponent,
    RegionToggleComponent,
    RouterLink,
  ],
  templateUrl: './analysis-error-posts.html',
  styleUrl: './analysis-error-posts.scss',
  providers: [provideJapaneseDateAdapter()],
})
export class AnalysisErrorPostsComponent {
  private readonly http = inject(HttpClient);
  private readonly storeLocations = signal<StoreLocations | null>(null);
  /** 店舗一覧と同じく、直前に選んだ地方を初期選択にする。 */
  protected readonly region = signal(loadStoreRegion());
  protected readonly postDate = signal(currentPostDate());
  /** 一覧に表示している投稿日付。日付を選び直しても「表示」を押すまでは変わらない。 */
  private readonly shownDate = signal(this.postDate());
  /** 削除アイコンを押して、削除の印を付けた投稿のID。一覧を取得し直すと外す。 */
  protected readonly deletedIds = signal<ReadonlySet<string>>(new Set());
  protected readonly actionLabels = postActionLabels;

  // 「表示」を押したときの投稿日付で取得する。
  protected readonly list = createAdminListState(() => {
    const date = this.postDate();
    return forkJoin({
      posts: loadAnalysisErrorPosts(this.http, date),
      locations: loadStoreLocations(this.http),
    }).pipe(
      tap(({ locations }) => {
        this.storeLocations.set(locations);
        this.shownDate.set(date);
        this.deletedIds.set(new Set());
      }),
      map(({ posts }) => posts),
    );
  });

  // 店舗一覧と同じく、選んだ地方の店舗の投稿だけを表示する。
  protected readonly regionPosts = computed(() => {
    const posts = this.list.records();
    const locations = this.storeLocations();
    return posts && posts.filter(post => isInRegion(locations, post.storeLocationId, this.region()));
  });
  protected readonly regionList: AdminListViewState = { ...this.list, records: this.regionPosts };
  protected readonly emptyMessage = computed(
    () => `${this.shownDate().toLocaleDateString('ja-JP')}の${this.region()}の解析エラー投稿はありません。`,
  );

  protected toggleDeleted(id: string): void {
    this.deletedIds.update(ids => {
      const next = new Set(ids);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }
}
