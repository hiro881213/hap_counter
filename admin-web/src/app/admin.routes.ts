import { type Routes } from '@angular/router';
import { AdminHomeComponent } from './pages/home/admin-home';
import { LocationMasterComponent } from './pages/locations/location-master';
import { StoreBbsDetailComponent } from './pages/store-list/store-bbs-detail';
import { StoreListComponent } from './pages/store-list/store-list';

export const adminRoutes: Routes = [
  { path: '', pathMatch: 'full', component: AdminHomeComponent, title: 'hap_counter 管理ホーム' },
  { path: 'stores', component: StoreListComponent, title: '店舗一覧 | hap_counter 管理' },
  {
    path: 'stores/:id/bbs-analysis',
    component: StoreBbsDetailComponent,
    data: { hideHeader: true },
    title: '店舗BBS解析詳細 | hap_counter 管理',
  },
  { path: 'locations', component: LocationMasterComponent, title: '場所マスタ | hap_counter 管理' },
];
