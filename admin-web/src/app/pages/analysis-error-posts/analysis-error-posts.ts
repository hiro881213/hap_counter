import { DatePipe } from '@angular/common';
import { HttpClient, type HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of, tap } from 'rxjs';
import { AdminListComponent } from '../../shared/admin-list/admin-list';
import { ListDeleteButtonComponent } from '../../shared/admin-list/list-delete-button';
import { ListUndoButtonComponent } from '../../shared/admin-list/list-undo-button';
import { createAdminListState, type AdminListViewState } from '../../shared/admin-list/admin-list-state';
import { provideJapaneseDateAdapter } from '../../shared/date-adapter';
import { confirmDelete } from '../../shared/dialogs/delete-confirmation-dialog';
import { currentPostDate } from '../../shared/post-date';
import { RegionToggleComponent } from '../../shared/region-toggle/region-toggle';
import { PostAvatarComponent } from '../store-list/post-avatar';
import { VisitCountsComponent } from '../store-list/visit-counts';
import { VisitEditor } from '../store-list/visit-editor';
import { happingBarsUrl } from '../store-list/store-record';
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
    VisitCountsComponent,
  ],
  templateUrl: './analysis-error-posts.html',
  styleUrl: './analysis-error-posts.scss',
  providers: [provideJapaneseDateAdapter()],
})
export class AnalysisErrorPostsComponent {
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  private readonly storeLocations = signal<StoreLocations | null>(null);
  /** 店舗一覧と同じく、直前に選んだ地方を初期選択にする。 */
  protected readonly region = signal(loadStoreRegion());
  protected readonly postDate = signal(currentPostDate());
  /** 一覧に表示している投稿日付。日付を選び直しても「表示」を押すまでは変わらない。 */
  private readonly shownDate = signal(this.postDate());
  /** 削除アイコンを押して削除設定した投稿のID。一覧を取得し直すと外す。 */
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
  /** 投稿ごとの来店年月日と人数の入力。一覧を取得し直すと初期状態に戻す。 */
  protected readonly editors = computed(
    () => new Map((this.list.records() ?? []).map(post => [post.id, new VisitEditor()])),
  );
  protected readonly regionList: AdminListViewState = { ...this.list, records: this.regionPosts };
  protected readonly emptyMessage = computed(
    () => `${this.shownDate().toLocaleDateString('ja-JP')}の${this.region()}の解析エラー投稿はありません。`,
  );

  /** 一括保存で削除する投稿。地方を切り替えて見えなくなった投稿も含める。 */
  private readonly postsToDelete = computed(() => {
    const ids = this.deletedIds();
    return (this.list.records() ?? []).filter(post => ids.has(post.id));
  });
  protected readonly canSave = computed(() => this.postsToDelete().length > 0 && !this.list.busy());

  /** 削除の印を付けた投稿を、店舗BBS解析詳細と同じAPIでまとめて削除し、一覧を取得し直す。 */
  protected saveAll(): void {
    const posts = this.postsToDelete();
    if (!this.canSave()) return;

    confirmDelete(this.dialog, {
      title: '投稿を一括削除',
      name: `削除設定した${posts.length}件の投稿`,
      description: '投稿に紐づく来店情報も削除されます。掲示板の元の投稿は残ります。',
    }).subscribe(confirmed => {
      if (!confirmed) return;

      // 1件失敗しても残りは削除する。やり直したときに削除済みの投稿で失敗しないよう、404は削除できたものとして扱う。
      const request = forkJoin(
        posts.map(post =>
          this.http.delete<void>(`${happingBarsUrl}/${post.storeId}/posts/${post.id}`).pipe(
            map(() => true),
            catchError((error: HttpErrorResponse) => of(error.status === 404)),
          ),
        ),
      ).pipe(
        tap(deleted => {
          if (!deleted.every(Boolean)) throw new Error('Some posts could not be deleted');
        }),
      );
      this.list.update(request, '削除', () => '削除できなかった投稿があります。もう一度お試しください。');
    });
  }

  /** 来店年月日と、男性・女性・不明のいずれかの人数を入力した投稿を編集中とする。 */
  protected isEditing(editor: VisitEditor): boolean {
    const { maleCount, femaleCount, unknownGenderCount } = editor.counts();
    return !!editor.date() && maleCount + femaleCount + unknownGenderCount > 0;
  }

  /** 削除設定と取り消しを切り替える。 */
  protected toggleDeleted(id: string): void {
    this.deletedIds.update(ids => {
      const next = new Set(ids);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }
}
