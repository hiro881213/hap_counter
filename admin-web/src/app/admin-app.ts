import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { isActive, NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';

const matchPage = { paths: 'exact', queryParams: 'ignored', fragment: 'ignored', matrixParams: 'ignored' } as const;

@Component({
  selector: 'app-root',
  imports: [MatButtonModule, MatMenuModule, RouterLink, RouterOutlet],
  templateUrl: './admin-app.html',
  styleUrl: './admin-app.scss',
})
export class AdminAppComponent {
  private readonly router = inject(Router);
  protected readonly hideHeader = toSignal(
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      map(() => this.router.routerState.snapshot.root.firstChild?.data['hideHeader'] === true),
    ),
  );
  protected readonly homeActive = isActive('/', this.router, matchPage);
  protected readonly storesActive = isActive('/stores', this.router, matchPage);
  protected readonly locationsActive = isActive('/locations', this.router, matchPage);
}
