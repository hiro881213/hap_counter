import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { AdminHomeComponent } from './admin-home';

describe('AdminHomeComponent', () => {
  it('shows links to every management screen', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(AdminHomeComponent);
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('h1')?.textContent).toBe('管理ホーム');
    const links = Array.from(page.querySelectorAll('nav a'), link => link.getAttribute('href'));
    expect(links).toEqual(['/stores', '/locations', '/analysis-error-posts', '/store-visitor-summary']);
  });
});
