import { Component } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';

@Component({
  selector: 'app-root',
  template: '<main><h1>管理画面</h1></main>',
})
class AdminAppComponent {}

bootstrapApplication(AdminAppComponent).catch((error) => console.error(error));
