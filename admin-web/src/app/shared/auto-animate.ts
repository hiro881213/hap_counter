import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import autoAnimate from '@formkit/auto-animate';

/**
 * 直下の要素の追加・削除・並び替えをなめらかに動かす。最初から並んでいる要素と、動きを減らす設定の端末では動かさない。
 * 付属の Angular 用ディレクティブは事前コンパイルに対応していないため、本体を直接使う。
 */
@Directive({ selector: '[appAutoAnimate]' })
export class AutoAnimateDirective {
  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      // テスト環境など、アニメーションに対応していない場合は何もしない。
      if (typeof host.animate !== 'function') return;
      const controller = autoAnimate(host, { duration: 200 });
      destroyRef.onDestroy(() => {
        controller.disable();
        controller.destroy?.();
      });
    });
  }
}
