import { type Routes } from '@angular/router';

export const adminRoutes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./pages/home/admin-home').then(m => m.AdminHomeComponent),
    title: 'hap_counter 管理ホーム',
  },
  {
    path: 'stores',
    loadComponent: () => import('./pages/store-list/store-list').then(m => m.StoreListComponent),
    data: { fitViewport: true },
    title: '店舗一覧 | hap_counter 管理',
  },
  {
    path: 'stores/:id/bbs-analysis',
    loadComponent: () => import('./pages/store-list/store-bbs-detail').then(m => m.StoreBbsDetailComponent),
    data: { hideHeader: true },
    title: '店舗BBS解析詳細 | hap_counter 管理',
  },
  {
    path: 'locations',
    loadComponent: () => import('./pages/locations/location-master').then(m => m.LocationMasterComponent),
    title: '場所マスタ | hap_counter 管理',
  },
  {
    path: 'analysis-error-posts',
    loadComponent: () =>
      import('./pages/analysis-error-posts/analysis-error-posts').then(m => m.AnalysisErrorPostsComponent),
    data: { fitViewport: true },
    title: '解析エラー投稿一覧 | hap_counter 管理',
  },
  {
    path: 'store-visitor-summary',
    loadComponent: () =>
      import('./pages/store-visitor-summary/store-visitor-summary').then(m => m.StoreVisitorSummaryComponent),
    data: { fitViewport: true },
    title: '店舗別人数集計 | hap_counter 管理',
  },
  {
    path: 'store-visitor-summary/:id',
    loadComponent: () =>
      import('./pages/store-visitor-summary/store-visitor-detail').then(m => m.StoreVisitorDetailComponent),
    data: { hideHeader: true, fitViewport: true },
    title: '店舗来店人数詳細 | hap_counter 管理',
  },
  {
    path: 'db-tables',
    loadComponent: () => import('./pages/db-tables/db-tables').then(m => m.DbTablesComponent),
    title: 'DBテーブル管理 | hap_counter 管理',
  },
];
