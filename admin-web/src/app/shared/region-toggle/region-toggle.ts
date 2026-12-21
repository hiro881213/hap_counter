import { Component, model } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { saveStoreRegion, storeRegions, type StoreRegion } from '../../pages/store-list/store-region';

/** 見出しの隣に置く関西・関東の切り替え。選んだ地方は保存し、次に開いた画面の初期選択にする。 */
@Component({
  selector: 'app-region-toggle',
  imports: [MatButtonToggleModule],
  template: `
    <mat-button-toggle-group aria-label="地方" [value]="region()" (change)="select($event.value)"
      hideSingleSelectionIndicator>
      @for (name of regions; track name) {
        <mat-button-toggle [value]="name">{{ name }}</mat-button-toggle>
      }
    </mat-button-toggle-group>
  `,
  styleUrl: './region-toggle.scss',
  host: { class: 'region-toggle' },
})
export class RegionToggleComponent {
  readonly region = model.required<StoreRegion>();
  protected readonly regions = storeRegions;

  protected select(region: StoreRegion): void {
    this.region.set(region);
    saveStoreRegion(region);
  }
}
