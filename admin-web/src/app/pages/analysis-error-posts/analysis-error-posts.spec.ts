import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { AnalysisErrorPostsComponent } from './analysis-error-posts';

describe('AnalysisErrorPostsComponent', () => {
  it('shows the page title', () => {
    const fixture = TestBed.createComponent(AnalysisErrorPostsComponent);
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('h1')?.textContent).toBe('解析エラー投稿リスト');
  });
});
