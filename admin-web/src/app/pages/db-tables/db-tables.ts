import { NgTemplateOutlet } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { catchError, map, type Observable, of, startWith, Subject, switchMap } from 'rxjs';
import { columnIcons, columnKind, columnOverview, type DbColumnInfo } from './db-column';

export const dbTablesUrl = '/api/admin/db-tables';

interface SelectedTable {
  table: string;
  /** 取得中は undefined、取得に失敗したときは null にする。 */
  columns?: readonly DbColumnInfo[] | null;
}

@Component({
  selector: 'app-db-tables',
  imports: [MatFormFieldModule, MatSelectModule, NgTemplateOutlet],
  templateUrl: './db-tables.html',
  styleUrl: './db-tables.scss',
})
export class DbTablesComponent {
  private readonly http = inject(HttpClient);

  /** 取得中は undefined、取得に失敗したときは null にする。 */
  protected readonly tables = toSignal(this.http.get<readonly string[]>(dbTablesUrl).pipe(catchError(() => of(null))));
  protected readonly columnIcons = columnIcons;
  protected readonly columnKind = columnKind;
  protected readonly columnOverview = columnOverview;

  protected readonly selection = new Subject<string>();
  protected readonly selected = toSignal(this.selection.pipe(switchMap(table => this.loadColumns(table))));

  private loadColumns(table: string): Observable<SelectedTable> {
    return this.http.get<readonly DbColumnInfo[]>(`${dbTablesUrl}/${encodeURIComponent(table)}/columns`).pipe(
      catchError(() => of(null)),
      map(columns => ({ table, columns })),
      startWith({ table }),
    );
  }
}
