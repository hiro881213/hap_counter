import type { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'hap_counter',
    loadComponent: () => import('./pages/home/home').then(m => m.HomePage),
  },
  {
    path: '**',
    title: 'ページが見つかりません | hap_counter',
    loadComponent: () => import('./pages/not-found/not-found').then(m => m.NotFoundPage),
  },
];
