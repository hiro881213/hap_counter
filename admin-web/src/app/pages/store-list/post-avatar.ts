import { Component, computed, effect, inject, input } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { postAvatars } from './post-avatars';
import type { BbsPost } from './store-record';

/** 投稿者タイプの顔アイコン。カップルは男性と女性の顔にハートを重ねる。ホバーで投稿者タイプを表示する。 */
@Component({
  selector: 'svg[appPostAvatar]',
  template: `
    @let avatar = this.avatar();
    @if (type() === 'CAPPLE') {
      <svg:path [attr.d]="avatars.MAN.path" transform="translate(0 8) scale(.88)" />
      <svg:path [attr.d]="avatars.WOMAN.path" transform="translate(19 8) scale(.88)" />
      <svg:path [attr.d]="avatar.path" transform="translate(13 23) scale(.58)" />
    } @else {
      <svg:path [attr.d]="avatar.path" transform="translate(3 3) scale(1.42)" />
    }
  `,
  styleUrl: './post-avatar.scss',
  hostDirectives: [MatTooltip],
  host: {
    class: 'post-avatar',
    role: 'img',
    viewBox: '0 0 40 40',
    fill: 'currentColor',
    '[attr.aria-label]': 'avatar().label',
    '[attr.data-type]': 'type()',
    '[style.color]': 'avatar().color',
  },
})
export class PostAvatarComponent {
  readonly type = input.required<BbsPost['authorType']>({ alias: 'appPostAvatar' });
  protected readonly avatars = postAvatars;
  protected readonly avatar = computed(() => postAvatars[this.type()] ?? postAvatars.OTHER);

  constructor() {
    const tooltip = inject(MatTooltip);
    effect(() => (tooltip.message = this.avatar().label));
  }
}
