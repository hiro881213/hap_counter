import { Component, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DATE_LOCALE, provideNativeDateAdapter } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { currentPostDate } from '../../shared/post-date';
import { RegionToggleComponent } from '../../shared/region-toggle/region-toggle';
import { loadStoreRegion } from '../store-list/store-region';

@Component({
  selector: 'app-analysis-error-posts',
  imports: [MatButtonModule, MatDatepickerModule, MatFormFieldModule, MatInputModule, RegionToggleComponent],
  templateUrl: './analysis-error-posts.html',
  styleUrl: './analysis-error-posts.scss',
  providers: [provideNativeDateAdapter(), { provide: MAT_DATE_LOCALE, useValue: 'ja-JP' }],
})
export class AnalysisErrorPostsComponent {
  /** 店舗一覧と同じく、直前に選んだ地方を初期選択にする。 */
  protected readonly region = signal(loadStoreRegion());
  protected readonly postDate = signal(currentPostDate());
}
