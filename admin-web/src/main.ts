import { provideHttpClient } from '@angular/common/http';
import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, RouterLink, RouterOutlet, type Routes } from '@angular/router';
import { StoreListComponent } from './store-list';

@Component({
  selector: 'app-admin-home',
  imports: [MatButtonModule, RouterLink],
  template: `
    <main>
      <h1>管理ホーム</h1>
      <nav aria-label="管理メニュー">
        <a mat-stroked-button routerLink="/stores">店舗一覧</a>
        <a mat-stroked-button routerLink="/locations">場所マスタ</a>
      </nav>
    </main>
  `,
  styles: `
    main {
      max-inline-size: 56rem;
      margin-inline: auto;
      padding: clamp(1rem, 5vw, 3rem);
    }

    h1 {
      margin: 0 0 1.25rem;
      font-size: 1.75rem;
    }

    nav {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
    }
  `,
})
class AdminHomeComponent {}

@Component({
  selector: 'app-location-master',
  template: '<main><h1>場所マスタ</h1></main>',
  styles: `
    main {
      max-inline-size: 56rem;
      margin-inline: auto;
      padding: clamp(1rem, 5vw, 3rem);
    }

    h1 {
      margin: 0;
      font-size: 1.75rem;
    }
  `,
})
class LocationMasterComponent {}

@Component({
  selector: 'app-root',
  imports: [MatButtonModule, RouterLink, RouterOutlet],
  template: `
    <header>
      <a mat-button routerLink="/">hap_counter 管理</a>
    </header>
    <router-outlet />
  `,
  styles: `
    :host {
      display: block;
      color: #182537;
      font-family: system-ui, sans-serif;
    }

    header {
      padding: 0.5rem clamp(1rem, 5vw, 3rem);
      border-block-end: 1px solid #dce3eb;
    }
  `,
})
class AdminAppComponent {}

const routes: Routes = [
  { path: '', pathMatch: 'full', component: AdminHomeComponent, title: 'hap_counter 管理ホーム' },
  { path: 'stores', component: StoreListComponent, title: '店舗一覧 | hap_counter 管理' },
  { path: 'locations', component: LocationMasterComponent, title: '場所マスタ | hap_counter 管理' },
];

bootstrapApplication(AdminAppComponent, {
  providers: [provideHttpClient(), provideRouter(routes)],
}).catch((error) => console.error(error));
