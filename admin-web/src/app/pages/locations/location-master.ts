import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal, type OnInit } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ListHeaderComponent } from '../../shared/list-header/list-header';
import { AddLocationDialogComponent } from './add-location-dialog';
import { locationsUrl } from './locations-url';

interface LocationInfo {
  readonly identifierId: string;
  readonly majorCategoryId: string;
  readonly middleCategoryId?: string | null;
  readonly minorCategoryId?: string | null;
  readonly name: string;
  readonly identifier: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

@Component({
  selector: 'app-location-master',
  imports: [DatePipe, MatProgressBarModule, ListHeaderComponent],
  templateUrl: './location-master.html',
  styleUrl: './location-master.scss',
})
export class LocationMasterComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  protected readonly locations = signal<readonly LocationInfo[] | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly loading = computed(() => this.locations() === null && !this.loadFailed());

  ngOnInit(): void {
    this.reloadLocations();
  }

  protected openAddDialog(): void {
    this.dialog.open<AddLocationDialogComponent, never, boolean>(AddLocationDialogComponent, {
      width: '32rem',
      maxWidth: 'calc(100vw - 2rem)',
    }).afterClosed().subscribe((saved) => {
      if (saved) this.reloadLocations();
    });
  }

  protected reloadLocations(): void {
    this.locations.set(null);
    this.loadFailed.set(false);
    this.http.get<readonly LocationInfo[]>(locationsUrl).subscribe({
      next: (locations) => this.locations.set(locations),
      error: () => this.loadFailed.set(true),
    });
  }
}
