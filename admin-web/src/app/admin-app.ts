import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { isActive, NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';

const matchPage = { paths: 'exact', queryParams: 'ignored', fragment: 'ignored', matrixParams: 'ignored' } as const;

@Component({
  selector: 'app-root',
  imports: [MatButtonModule, MatMenuModule, RouterLink, RouterOutlet],
  templateUrl: './admin-app.html',
  styleUrl: './admin-app.scss',
  host: { '[class.fit-viewport]': 'fitViewport()' },
})
export class AdminAppComponent {
  private readonly router = inject(Router);
  private readonly routeData = toSignal(
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      map(() => this.router.routerState.snapshot.root.firstChild?.data ?? {}),
    ),
  );
  protected readonly hideHeader = computed(() => this.routeData()?.['hideHeader'] === true);
  /** 画面の高さに収める画面では、ページ全体ではなく画面内の一覧だけをスクロールさせる。 */
  protected readonly fitViewport = computed(() => this.routeData()?.['fitViewport'] === true);
  protected readonly homeActive = isActive('/', this.router, matchPage);
  protected readonly storesActive = isActive('/stores', this.router, matchPage);
  protected readonly locationsActive = isActive('/locations', this.router, matchPage);
  protected readonly analysisErrorPostsActive = isActive('/analysis-error-posts', this.router, matchPage);
  protected readonly storeVisitorSummaryActive = isActive('/store-visitor-summary', this.router, matchPage);
  protected readonly dbTablesActive = isActive('/db-tables', this.router, matchPage);
}
