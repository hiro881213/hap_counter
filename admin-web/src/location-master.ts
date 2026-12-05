import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { MatProgressBarModule } from '@angular/material/progress-bar';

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
  imports: [DatePipe, MatProgressBarModule],
  templateUrl: './location-master.html',
  styleUrl: './location-master.scss',
})
export class LocationMasterComponent implements OnInit {
  private readonly http = inject(HttpClient);
  protected readonly locations = signal<readonly LocationInfo[] | null>(null);
  protected readonly loadFailed = signal(false);

  ngOnInit(): void {
    this.http.get<readonly LocationInfo[]>('/api/admin/locations').subscribe({
      next: (locations) => this.locations.set(locations),
      error: () => this.loadFailed.set(true),
    });
  }
}
