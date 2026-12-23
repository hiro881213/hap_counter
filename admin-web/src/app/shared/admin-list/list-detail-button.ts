import { Component } from '@angular/core';

@Component({
  selector: 'button[appListDetail]',
  host: { class: 'list-row-action', type: 'button' },
  template: `
    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
      <path
        d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zM6 20V4h7v5h5v11H6zm2-8h8v2H8v-2zm0 4h8v2H8v-2z"
      />
    </svg>
  `,
})
export class ListDetailButtonComponent {}
