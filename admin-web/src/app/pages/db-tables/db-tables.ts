import { HttpClient } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { catchError, of } from 'rxjs';

export const dbTablesUrl = '/api/admin/db-tables';

@Component({
  selector: 'app-db-tables',
  imports: [MatFormFieldModule, MatSelectModule],
  templateUrl: './db-tables.html',
  styleUrl: './db-tables.scss',
})
export class DbTablesComponent {
  /** 取得中は undefined、取得に失敗したときは null にする。 */
  protected readonly tables = toSignal(
    inject(HttpClient)
      .get<readonly string[]>(dbTablesUrl)
      .pipe(catchError(() => of(null))),
  );
}
